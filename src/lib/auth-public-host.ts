/**
 * Grok Build (publish-app) serves the app at `*.apps.grok.bot` but forwards
 * `Host` / `X-Forwarded-Host` as the Vercel deployment. Next.js Server Actions
 * compare `Origin` to that forwarded host and reject the mismatch unless the
 * public host is in `experimental.serverActions.allowedOrigins`. Auth.js uses
 * the same headers to build callback URLs, so we also rewrite them from Origin.
 */
export const GROK_BUILD_ACTION_ORIGINS = ["*.apps.grok.bot", "**.apps.grok.bot"] as const;

const GROK_BOT_HOST = /(?:^|\.)apps\.grok\.bot$/i;

function hostnameIfGrokBot(raw: string | null | undefined) {
  if (!raw?.trim()) return null;
  try {
    const url = raw.includes("://") ? new URL(raw) : new URL(`https://${raw}`);
    return GROK_BOT_HOST.test(url.hostname) ? url.hostname : null;
  } catch {
    return null;
  }
}

/** Public hostname from the browser (`Origin`/`Referer`) or AUTH_URL/APP_URL. */
export function publicHostnameFromHeaders(headers: Headers) {
  for (const raw of [headers.get("origin"), headers.get("referer")]) {
    const host = hostnameIfGrokBot(raw);
    if (host) return host;
  }
  return hostnameIfGrokBot(process.env.AUTH_URL) ?? hostnameIfGrokBot(process.env.APP_URL);
}

export function applyPublicAuthHostHeaders(headers: Headers) {
  const host = publicHostnameFromHeaders(headers);
  if (!host) return headers;
  const next = new Headers(headers);
  next.set("x-forwarded-host", host);
  next.set("host", host);
  return next;
}
