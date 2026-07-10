/**
 * The externally visible origin of a request, for building absolute URLs (OAuth redirect URIs,
 * redirect responses). `request.url` is WRONG for this in production: the standalone Next server
 * builds it from its bind address (https://0.0.0.0:3000/...) rather than the Host header, so a
 * redirect_uri derived from it never matches what's registered with the OAuth provider.
 *
 * Resolution order:
 *  1. `PUBLIC_ORIGIN` env — explicit, set by the deployment (compose passes https://WEBMAIL_DOMAIN).
 *  2. `X-Forwarded-Host` + `X-Forwarded-Proto` — set by the reverse proxy (Caddy sets both by default).
 *  3. The `Host` header (direct access, e.g. local dev without a proxy).
 *  4. `request.url`'s own origin — last resort.
 */
export function externalOrigin(request: Request): string {
  const env = process.env.PUBLIC_ORIGIN?.trim();
  if (env) return env.replace(/\/$/, '');

  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const host = forwardedHost || request.headers.get('host')?.trim();
  if (host) return `${forwardedProto || 'http'}://${host}`;

  return new URL(request.url).origin;
}

/** An absolute URL at the request's external origin, e.g. externalUrl(req, '/mail/settings'). */
export function externalUrl(request: Request, path: string): URL {
  return new URL(path, `${externalOrigin(request)}/`);
}

/**
 * Same resolution for SERVER ACTIONS, which have `next/headers` but no Request. Used to build the
 * absolute /sign/<token> links that go out by email.
 */
export function externalOriginFromHeaders(headers: {
  get(name: string): string | null;
}): string {
  const env = process.env.PUBLIC_ORIGIN?.trim();
  if (env) return env.replace(/\/$/, '');
  const forwardedHost = headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const host = forwardedHost || headers.get('host')?.trim();
  if (host) return `${forwardedProto || 'http'}://${host}`;
  return 'http://localhost:3000';
}
