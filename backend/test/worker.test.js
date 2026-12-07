import test from "node:test";
import assert from "node:assert/strict";
import worker, { validateAndNormalizeUrl } from "../src/index.js";

const createMockDb = () => {
  const links = new Map();
  const rateLimits = new Map();

  const execute = (sql, params) => {
    const normalized = sql.replace(/\s+/g, " ").trim();

    if (normalized.startsWith("SELECT count FROM rate_limits")) {
      const row = rateLimits.get(params[0]);
      return { first: async () => (row ? { count: row.count } : null) };
    }

    if (normalized.startsWith("INSERT INTO rate_limits")) {
      const [key, resetAt] = params;
      const existing = rateLimits.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        rateLimits.set(key, { count: 1, reset_at: resetAt });
      }
      return { run: async () => ({ success: true }) };
    }

    if (normalized.startsWith("DELETE FROM rate_limits")) {
      const cutoff = params[0];
      for (const [k, v] of rateLimits.entries()) {
        if (v.reset_at < cutoff) rateLimits.delete(k);
      }
      return { run: async () => ({ success: true }) };
    }

    if (normalized.startsWith("SELECT 1 FROM links WHERE code = ?")) {
      return {
        first: async () => (links.has(params[0]) ? { 1: 1 } : null)
      };
    }

    if (normalized.startsWith("SELECT code, expires_at FROM links WHERE code = ?")) {
      const row = links.get(params[0]);
      return {
        first: async () =>
          row ? { code: row.code, expires_at: row.expires_at } : null
      };
    }

    if (normalized.startsWith("SELECT original_url, expires_at FROM links WHERE code = ?")) {
      const row = links.get(params[0]);
      return {
        first: async () =>
          row ? { original_url: row.original_url, expires_at: row.expires_at } : null
      };
    }

    if (
      normalized.startsWith(
        "SELECT code, original_url, created_at, clicks, expires_at, is_custom_alias FROM links WHERE code = ?"
      )
    ) {
      const row = links.get(params[0]);
      return { first: async () => (row ? { ...row } : null) };
    }

    if (normalized.startsWith("INSERT INTO links")) {
      const [code, originalUrl, createdAt, expiresAt, isCustom] = params;
      links.set(code, {
        code,
        original_url: originalUrl,
        created_at: createdAt,
        clicks: 0,
        expires_at: expiresAt,
        is_custom_alias: isCustom
      });
      return { run: async () => ({ success: true }) };
    }

    if (normalized.startsWith("DELETE FROM links WHERE code = ?")) {
      links.delete(params[0]);
      return { run: async () => ({ success: true }) };
    }

    if (normalized.startsWith("UPDATE links SET clicks = clicks + 1 WHERE code = ?")) {
      const row = links.get(params[0]);
      if (row) row.clicks += 1;
      return { run: async () => ({ success: true }) };
    }

    throw new Error(`Unhandled SQL in mock: ${normalized}`);
  };

  return {
    links,
    prepare: (sql) => ({
      bind: (...params) => execute(sql, params)
    })
  };
};

const makeEnv = (overrides = {}) => ({
  DB: createMockDb(),
  ALLOWED_ORIGIN: "*",
  PUBLIC_BASE_URL: "",
  RATE_LIMIT_MAX: "30",
  ...overrides
});

test("validateAndNormalizeUrl blocks dangerous schemes and preserves query/fragment", () => {
  assert.equal(validateAndNormalizeUrl("javascript:alert(1)").ok, false);
  assert.equal(validateAndNormalizeUrl("data:text/html,hi").ok, false);
  assert.equal(validateAndNormalizeUrl("file:///etc/passwd").ok, false);
  assert.equal(validateAndNormalizeUrl("not a url").ok, false);

  const valid = validateAndNormalizeUrl("https://example.com/path?a=1&b=2#sec");
  assert.equal(valid.ok, true);
  assert.equal(valid.url, "https://example.com/path?a=1&b=2#sec");
});

test("POST /api/shorten creates link, GET /:code redirects 302 and increments clicks", async () => {
  const env = makeEnv();
  const req = new Request("https://gotiny.test/api/shorten", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://example.com/docs?ref=gotiny#top" })
  });

  const res = await worker.fetch(req, env, {});
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.match(body.code, /^[0-9a-zA-Z]{7}$/);
  assert.equal(body.shortUrl, `https://gotiny.test/${body.code}`);
  assert.equal(body.originalUrl, "https://example.com/docs?ref=gotiny#top");

  const redirectRes = await worker.fetch(
    new Request(`https://gotiny.test/${body.code}`),
    env,
    {}
  );
  assert.equal(redirectRes.status, 302);
  assert.equal(
    redirectRes.headers.get("Location"),
    "https://example.com/docs?ref=gotiny#top"
  );

  const infoRes = await worker.fetch(
    new Request(`https://gotiny.test/api/links/${body.code}`),
    env,
    {}
  );
  assert.equal(infoRes.status, 200);
  const info = await infoRes.json();
  assert.equal(info.clicks, 1);
});

test("Unknown and expired codes return 404", async () => {
  const env = makeEnv();
  const unknownRes = await worker.fetch(
    new Request("https://gotiny.test/nope123"),
    env,
    {}
  );
  assert.equal(unknownRes.status, 404);

  env.DB.links.set("expired1", {
    code: "expired1",
    original_url: "https://example.com",
    created_at: "2020-01-01T00:00:00.000Z",
    clicks: 0,
    expires_at: "2020-01-02T00:00:00.000Z",
    is_custom_alias: 0
  });

  const expiredRes = await worker.fetch(
    new Request("https://gotiny.test/expired1"),
    env,
    {}
  );
  assert.equal(expiredRes.status, 404);
});

test("Custom alias conflict returns 409 and rate limit returns 429", async () => {
  const env = makeEnv({ RATE_LIMIT_MAX: "2" });

  const first = await worker.fetch(
    new Request("https://gotiny.test/api/shorten", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
      body: JSON.stringify({ url: "https://example.com/1", alias: "my-link" })
    }),
    env,
    {}
  );
  assert.equal(first.status, 201);

  const dup = await worker.fetch(
    new Request("https://gotiny.test/api/shorten", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
      body: JSON.stringify({ url: "https://example.com/2", alias: "my-link" })
    }),
    env,
    {}
  );
  assert.equal(dup.status, 409);

  const limited = await worker.fetch(
    new Request("https://gotiny.test/api/shorten", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
      body: JSON.stringify({ url: "https://example.com/3" })
    }),
    env,
    {}
  );
  assert.equal(limited.status, 429);
});

