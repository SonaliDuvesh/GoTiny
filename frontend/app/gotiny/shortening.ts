export type ShortenResult = {
  code: string;
  shortUrl: string;
  originalUrl: string;
  createdAt?: string;
};

export type ApiErrorCode =
  | "INVALID_URL"
  | "UNAVAILABLE"
  | "RATE_LIMITED"
  | "REQUEST_FAILED";

export class ShortenError extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = "ShortenError";
    this.code = code;
  }
}

const BLOCKED_SCHEMES = new Set([
  "javascript:",
  "data:",
  "file:",
  "vbscript:",
  "blob:",
  "about:"
]);

export const resolveApiBase = (): string => {
  const params = new URLSearchParams(window.location.search);
  const queryApi = params.get("api")?.trim();
  if (queryApi) return queryApi.replace(/\/+$/, "");

  const globalConfig = (
    window as Window & { GOTINY_CONFIG?: { apiBaseUrl?: string } }
  ).GOTINY_CONFIG;
  if (globalConfig?.apiBaseUrl?.trim()) {
    return globalConfig.apiBaseUrl.trim().replace(/\/+$/, "");
  }

  const meta = document
    .querySelector<HTMLMetaElement>('meta[name="gotiny-api-base"]')
    ?.content.trim();
  if (meta) return meta.replace(/\/+$/, "");

  const { hostname, protocol } = window.location;
  if (
    protocol === "file:" ||
    hostname === "localhost" ||
    hostname === "127.0.0.1"
  ) {
    return "http://127.0.0.1:8787";
  }

  return "";
};

export const validateClientUrl = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ShortenError("INVALID_URL", "Please paste a URL to shorten.");
  }

  if (/\s/.test(trimmed)) {
    throw new ShortenError(
      "INVALID_URL",
      "URLs cannot contain spaces. Please check the link."
    );
  }

  const lower = trimmed.toLowerCase();
  for (const scheme of BLOCKED_SCHEMES) {
    if (lower.startsWith(scheme)) {
      throw new ShortenError(
        "INVALID_URL",
        `Links using ${scheme} are not allowed.`
      );
    }
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new ShortenError(
      "INVALID_URL",
      "That doesn't look like a valid URL. Try including https://."
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ShortenError(
      "INVALID_URL",
      "Only http:// and https:// links are supported."
    );
  }

  if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
    throw new ShortenError(
      "INVALID_URL",
      "Please enter a valid domain name (for example, https://example.com)."
    );
  }

  return parsed.toString();
};

export const shortenUrl = async (
  rawUrl: string,
  apiBase = resolveApiBase()
): Promise<ShortenResult> => {
  const normalizedUrl = validateClientUrl(rawUrl);
  const endpoint = `${apiBase}/api/shorten`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({ url: normalizedUrl })
    });
  } catch {
    throw new ShortenError(
      "UNAVAILABLE",
      "Unable to reach the GoTiny service. Please try again in a moment."
    );
  }

  let payload: Record<string, unknown> | null = null;
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const serverMessage =
      typeof payload?.error === "string"
        ? payload.error
        : "Could not shorten this URL right now.";
    if (response.status === 429) {
      throw new ShortenError("RATE_LIMITED", serverMessage);
    }
    if (response.status >= 500) {
      throw new ShortenError("UNAVAILABLE", serverMessage);
    }
    throw new ShortenError("REQUEST_FAILED", serverMessage);
  }

  if (
    !payload ||
    typeof payload.code !== "string" ||
    typeof payload.shortUrl !== "string" ||
    typeof payload.originalUrl !== "string"
  ) {
    throw new ShortenError(
      "REQUEST_FAILED",
      "Unexpected response from the GoTiny service."
    );
  }

  return {
    code: payload.code,
    shortUrl: payload.shortUrl,
    originalUrl: payload.originalUrl,
    createdAt: typeof payload.createdAt === "string" ? payload.createdAt : undefined
  };
};

