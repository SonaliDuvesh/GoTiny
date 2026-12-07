const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const CODE_LENGTH = 7;
const MAX_URL_LENGTH = 2048;
const RESERVED_CODES = new Set(["api", "health", "favicon.ico", "robots.txt"]);
const ALIAS_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;
const CODE_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;

const BLOCKED_SCHEMES = new Set([
  "javascript:",
  "data:",
  "file:",
  "vbscript:",
  "blob:",
  "about:"
]);

const corsHeaders = (request, env) => {
  const configured = env.ALLOWED_ORIGIN?.trim() || "*";
  if (configured === "*") {
    return {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept",
      "Access-Control-Max-Age": "86400"
    };
  }

  const allowed = configured
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const requestOrigin = request.headers.get("Origin") || "";
  const matchedOrigin = allowed.includes(requestOrigin)
    ? requestOrigin
    : allowed[0];

  return {
    "Access-Control-Allow-Origin": matchedOrigin,
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Max-Age": "86400"
  };
};

const jsonResponse = (data, status, env, request) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(request, env)
    }
  });

const notFoundPage = (code) =>
  new Response(
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Link not found  GoTiny</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0d1408; color: #fff4e0; font-family: system-ui, sans-serif; }
    main { text-align: center; padding: 2rem; max-width: 28rem; }
    h1 { font-size: 1.5rem; margin: 0 0 0.5rem; font-weight: 500; }
    p { margin: 0; opacity: 0.75; font-size: 0.95rem; line-height: 1.5; }
  </style>
</head>
<body>
  <main>
    <h1>404  Link not found</h1>
    <p>The short link <code>/${escapeHtml(code)}</code> does not exist or has expired.</p>
  </main>
</body>
</html>`,
    {
      status: 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      }
    }
  );

const escapeHtml = (value) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const validateAndNormalizeUrl = (raw) => {
  if (typeof raw !== "string") {
    return { ok: false, error: "A URL string is required." };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Please provide a URL to shorten." };
  }

  if (trimmed.length > MAX_URL_LENGTH) {
    return {
      ok: false,
      error: `URL exceeds the maximum length of ${MAX_URL_LENGTH} characters.`
    };
  }

  if (/\s/.test(trimmed)) {
    return { ok: false, error: "URLs cannot contain whitespace." };
  }

  const lower = trimmed.toLowerCase();
  for (const scheme of BLOCKED_SCHEMES) {
    if (lower.startsWith(scheme)) {
      return { ok: false, error: `Links using ${scheme} are not allowed.` };
    }
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: "Invalid URL format." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// URLs are allowed." };
  }

  if (
    !parsed.hostname ||
    (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")
  ) {
    return { ok: false, error: "URL must include a valid domain name." };
  }

  return { ok: true, url: parsed.toString() };
};

export const generateShortCode = (length = CODE_LENGTH) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += BASE62[bytes[i] % BASE62.length];
  }
  return out;
};

const isExpired = (expiresAt) => {
  if (!expiresAt) return false;
  const ts = Date.parse(expiresAt);
  return Number.isFinite(ts) && ts <= Date.now();
};

const buildShortUrl = (code, request, env) => {
  const configured = env.PUBLIC_BASE_URL?.trim();
  const base = configured
    ? configured.replace(/\/+$/, "")
    : new URL(request.url).origin;
  return `${base}/${code}`;
};

const checkRateLimit = async (db, request, env) => {
  const max = Number.parseInt(env.RATE_LIMIT_MAX || "30", 10);
  if (!Number.isFinite(max) || max <= 0) return true;

  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown";
  const nowSec = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(nowSec / 60);
  const key = `${ip}:${bucket}`;
  const resetAt = (bucket + 1) * 60;

  try {
    const existing = await db
      .prepare("SELECT count FROM rate_limits WHERE key = ?")
      .bind(key)
      .first();

    if (existing && existing.count >= max) {
      return false;
    }

    await db
      .prepare(
        `INSERT INTO rate_limits (key, count, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET count = count + 1`
      )
      .bind(key, resetAt)
      .run();

    await db
      .prepare("DELETE FROM rate_limits WHERE reset_at < ?")
      .bind(nowSec)
      .run();
  } catch {

  }
  return true;
};

const handleShorten = async (request, env) => {
  const allowed = await checkRateLimit(env.DB, request, env);
  if (!allowed) {
    return jsonResponse(
      { error: "Too many requests. Please wait a moment and try again." },
      429,
      env,
      request
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400, env, request);
  }

  const validation = validateAndNormalizeUrl(body?.url);
  if (!validation.ok) {
    return jsonResponse({ error: validation.error }, 400, env, request);
  }
  const originalUrl = validation.url;

  let expiresAt = null;
  if (body?.expiresInSeconds !== undefined && body?.expiresInSeconds !== null) {
    const seconds = Number(body.expiresInSeconds);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 315360000) {
      return jsonResponse(
        { error: "expiresInSeconds must be a positive number up to 10 years." },
        400,
        env,
        request
      );
    }
    expiresAt = new Date(Date.now() + seconds * 1000).toISOString();
  }

  const rawAlias = typeof body?.alias === "string" ? body.alias.trim() : "";
  if (rawAlias) {
    if (!ALIAS_PATTERN.test(rawAlias) || RESERVED_CODES.has(rawAlias.toLowerCase())) {
      return jsonResponse(
        {
          error:
            "Custom alias must be 3–32 characters (letters, numbers, - or _) and not reserved."
        },
        400,
        env,
        request
      );
    }

    const existingAlias = await env.DB.prepare(
      "SELECT code, expires_at FROM links WHERE code = ?"
    )
      .bind(rawAlias)
      .first();

    if (existingAlias && !isExpired(existingAlias.expires_at)) {
      return jsonResponse({ error: "That custom alias is already in use." }, 409, env, request);
    }

    if (existingAlias && isExpired(existingAlias.expires_at)) {
      await env.DB.prepare("DELETE FROM links WHERE code = ?").bind(rawAlias).run();
    }

    const createdAt = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO links (code, original_url, created_at, clicks, expires_at, is_custom_alias)
       VALUES (?, ?, ?, 0, ?, 1)`
    )
      .bind(rawAlias, originalUrl, createdAt, expiresAt)
      .run();

    return jsonResponse(
      {
        code: rawAlias,
        shortUrl: buildShortUrl(rawAlias, request, env),
        originalUrl,
        createdAt,
        expiresAt
      },
      201,
      env,
      request
    );
  }

  let code = "";
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = generateShortCode(CODE_LENGTH);
    if (RESERVED_CODES.has(candidate.toLowerCase())) continue;

    const exists = await env.DB.prepare("SELECT 1 FROM links WHERE code = ?")
      .bind(candidate)
      .first();

    if (!exists) {
      code = candidate;
      break;
    }
  }

  if (!code) {
    return jsonResponse(
      { error: "Unable to allocate a unique short code. Please retry." },
      503,
      env,
      request
    );
  }

  const createdAt = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO links (code, original_url, created_at, clicks, expires_at, is_custom_alias)
     VALUES (?, ?, ?, 0, ?, 0)`
  )
    .bind(code, originalUrl, createdAt, expiresAt)
    .run();

  return jsonResponse(
    {
      code,
      shortUrl: buildShortUrl(code, request, env),
      originalUrl,
      createdAt,
      expiresAt
    },
    201,
    env,
    request
  );
};

const handleGetLink = async (code, request, env) => {
  if (!CODE_PATTERN.test(code)) {
    return jsonResponse({ error: "Invalid link code." }, 400, env, request);
  }

  const row = await env.DB.prepare(
    "SELECT code, original_url, created_at, clicks, expires_at, is_custom_alias FROM links WHERE code = ?"
  )
    .bind(code)
    .first();

  if (!row || isExpired(row.expires_at)) {
    return jsonResponse({ error: "Short link not found." }, 404, env, request);
  }

  return jsonResponse(
    {
      code: row.code,
      shortUrl: buildShortUrl(row.code, request, env),
      originalUrl: row.original_url,
      createdAt: row.created_at,
      clicks: row.clicks,
      expiresAt: row.expires_at,
      isCustomAlias: Boolean(row.is_custom_alias)
    },
    200,
    env,
    request
  );
};

const handleRedirect = async (code, env, ctx) => {
  if (!CODE_PATTERN.test(code)) {
    return notFoundPage(code);
  }

  const row = await env.DB.prepare(
    "SELECT original_url, expires_at FROM links WHERE code = ?"
  )
    .bind(code)
    .first();

  if (!row || isExpired(row.expires_at)) {
    return notFoundPage(code);
  }

  const increment = env.DB.prepare(
    "UPDATE links SET clicks = clicks + 1 WHERE code = ?"
  )
    .bind(code)
    .run();

  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(increment);
  } else {
    await increment;
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: row.original_url,
      "Cache-Control": "no-store"
    }
  });
};

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/health") {
      return jsonResponse({ ok: true, service: "gotiny-api" }, 200, env, request);
    }

    if (request.method === "POST" && path === "/api/shorten") {
      return handleShorten(request, env);
    }

    if (request.method === "GET" && path.startsWith("/api/links/")) {
      const code = decodeURIComponent(path.slice("/api/links/".length));
      if (!code || code.includes("/")) {
        return jsonResponse({ error: "Invalid link code." }, 400, env, request);
      }
      return handleGetLink(code, request, env);
    }

    if (request.method === "GET" && path.length > 1 && !path.slice(1).includes("/")) {
      const code = decodeURIComponent(path.slice(1));
      if (!RESERVED_CODES.has(code.toLowerCase())) {
        return handleRedirect(code, env, ctx);
      }
    }

    return jsonResponse({ error: "Not found." }, 404, env, request);
  }
};

