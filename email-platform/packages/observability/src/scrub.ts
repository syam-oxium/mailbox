/**
 * Redaction rules shared by every Sentry client in the platform.
 *
 * This is a MAIL platform: the payloads that flow through it are the users' private correspondence.
 * An error report is the one place that content can escape the server unnoticed — an exception
 * message routinely embeds the string that failed to parse, and a breadcrumb routinely embeds the
 * URL that carried a token. Everything leaving for Sentry therefore goes through {@link scrubText}
 * first, and structures go through {@link scrubEvent}, which walks the whole event.
 *
 * The stance is deliberately blunt: over-redacting costs a little debuggability, under-redacting
 * leaks a customer's mail into a third-party service. Anything that MIGHT be an address or a secret
 * is replaced. Pure functions, no Sentry types — so they are unit-testable on their own.
 */

/** Placeholder left in place of a redacted email address. */
export const EMAIL_PLACEHOLDER = '[email]';
/** Placeholder left in place of a redacted secret/credential. */
export const SECRET_PLACEHOLDER = '[redacted]';

/**
 * Query/body/header parameter names whose VALUE is always a credential. Matched case-insensitively
 * as a whole word, so `x-inbound-secret`, `access_token` and `apiKey` all hit.
 */
const SECRET_KEY_PATTERN =
  /(secret|token|password|passwd|pwd|authorization|auth|cookie|session|credential|api[_-]?key|signature|dkim|private[_-]?key|ticket)/i;

/** Header names dropped wholesale — none of them are ever needed to diagnose a crash. */
const DROPPED_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'proxy-authorization',
  'x-inbound-secret',
  'x-chat-bridge-secret',
]);

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** `key=value` / `key: value` pairs where the key names a credential. */
const SECRET_ASSIGNMENT_RE =
  /\b([A-Za-z0-9_-]*(?:secret|token|password|passwd|pwd|api[_-]?key|credential|signature)[A-Za-z0-9_-]*)\s*[=:]\s*("[^"]*"|'[^']*'|[^\s,;&)}\]]+)/gi;
/** `Bearer <jwt>` / `Basic <b64>` authorization values wherever they appear in free text. */
const BEARER_RE = /\b(Bearer|Basic|Digest)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
/** Long opaque blobs — JWTs, hex keys, base64 secrets — that carry no diagnostic value. */
const LONG_TOKEN_RE =
  /\b[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|\b[A-Fa-f0-9]{40,}\b/g;

/** Longest string we will ever forward. Mail bodies are megabytes; a stack frame never is. */
const MAX_TEXT_LENGTH = 2_000;
/** How deep the recursive walk goes before it stops descending (cycle/blowup guard). */
const MAX_DEPTH = 8;

/**
 * Redact one string: credentials first (their values may themselves look like addresses), then
 * addresses, then truncate. Returns the input unchanged when there is nothing to redact.
 */
export function scrubText(input: string): string {
  let out = input
    .replace(SECRET_ASSIGNMENT_RE, (_m, key: string) => `${key}=${SECRET_PLACEHOLDER}`)
    .replace(BEARER_RE, (_m, scheme: string) => `${scheme} ${SECRET_PLACEHOLDER}`)
    .replace(LONG_TOKEN_RE, SECRET_PLACEHOLDER)
    .replace(EMAIL_RE, EMAIL_PLACEHOLDER);
  if (out.length > MAX_TEXT_LENGTH) out = `${out.slice(0, MAX_TEXT_LENGTH)}… [truncated]`;
  return out;
}

/** Whether a key name means "this value is a credential" (so the value is dropped, not scanned). */
export function isSecretKey(key: string): boolean {
  return SECRET_KEY_PATTERN.test(key);
}

/**
 * Recursively redact an arbitrary structure: strings via {@link scrubText}, values under
 * credential-named keys wholesale. Non-plain values (numbers, booleans, null) pass through — they
 * cannot carry mail content and are often the only thing that makes a report actionable.
 */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[depth-limit]';
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (DROPPED_HEADERS.has(key.toLowerCase())) continue;
    out[key] = isSecretKey(key) ? SECRET_PLACEHOLDER : scrubValue(v, depth + 1);
  }
  return out;
}

/** Strip the query string's values from a URL, keeping the path (and the parameter NAMES). */
export function scrubUrl(url: string): string {
  const q = url.indexOf('?');
  if (q === -1) return scrubText(url);
  const path = url.slice(0, q);
  const hashAt = url.indexOf('#', q);
  const query = url.slice(q + 1, hashAt === -1 ? undefined : hashAt);
  const keys = query
    .split('&')
    .filter(Boolean)
    .map((pair) => pair.split('=')[0])
    .filter(Boolean);
  const rendered = keys.length ? `?${keys.map((k) => `${k}=${SECRET_PLACEHOLDER}`).join('&')}` : '';
  return `${scrubText(path)}${rendered}`;
}

/**
 * The shape of the pieces of a Sentry event we rewrite. Declared structurally rather than importing
 * Sentry's `Event`, so this module stays dependency-free and usable from the browser bundle too.
 */
export interface ScrubbableEvent {
  message?: unknown;
  exception?: { values?: Array<{ value?: unknown; type?: unknown }> } | undefined;
  breadcrumbs?: Array<{ message?: unknown; data?: unknown }> | undefined;
  request?:
    | {
        url?: unknown;
        query_string?: unknown;
        headers?: unknown;
        cookies?: unknown;
        data?: unknown;
      }
    | undefined;
  extra?: unknown;
  contexts?: unknown;
  tags?: unknown;
  user?: unknown;
  [key: string]: unknown;
}

/**
 * Redact a whole Sentry event in place-safe (copy-on-write) fashion. Wired as `beforeSend` /
 * `beforeSendTransaction` in every `Sentry.init` in the platform — see `initSentry`.
 *
 * `user` is reduced to an opaque id: knowing WHICH user hit an error is worth a lot, knowing their
 * address is not worth mailing to a third party, so an address is hashed down to a stable tag by the
 * caller before it ever gets here and anything left is dropped.
 */
export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  const next: ScrubbableEvent = { ...event };

  if (typeof next.message === 'string') next.message = scrubText(next.message);
  if (next.exception?.values) {
    next.exception = {
      ...next.exception,
      values: next.exception.values.map((v) => ({
        ...v,
        ...(typeof v.value === 'string' ? { value: scrubText(v.value) } : {}),
      })),
    };
  }
  if (next.breadcrumbs) {
    next.breadcrumbs = next.breadcrumbs.map((b) => ({
      ...b,
      ...(typeof b.message === 'string' ? { message: scrubText(b.message) } : {}),
      ...(b.data !== undefined ? { data: scrubValue(b.data) } : {}),
    }));
  }
  if (next.request) {
    const { headers: _h, cookies: _c, data: _d, ...rest } = next.request;
    next.request = {
      ...rest,
      ...(typeof next.request.url === 'string' ? { url: scrubUrl(next.request.url) } : {}),
      // Bodies are mail. Never forwarded, in any form.
      ...(next.request.query_string !== undefined ? { query_string: SECRET_PLACEHOLDER } : {}),
    };
  }
  if (next.extra !== undefined) next.extra = scrubValue(next.extra);
  if (next.contexts !== undefined) next.contexts = scrubValue(next.contexts);
  if (next.tags !== undefined) next.tags = scrubValue(next.tags);
  if (next.user !== undefined) {
    const user = next.user as { id?: unknown } | null;
    next.user = user && typeof user === 'object' && user.id !== undefined ? { id: user.id } : null;
  }

  return next as T;
}
