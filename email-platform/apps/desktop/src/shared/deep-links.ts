import { APP_PROTOCOL } from './branding';

/**
 * Translating OS-level links into in-app routes.
 *
 * Two kinds arrive:
 *  • `mailto:` — the app registers as a mail handler, so clicking an address anywhere on the
 *    machine opens the Threadbox composer, prefilled.
 *  • `threadbox://…` — the app's own scheme, used by "open in app" links and by the installer's
 *    protocol registration. The path is passed through to the web app as a normal route.
 *
 * Both resolve to a PATH ONLY (never a full URL); the caller joins it onto the configured server
 * origin. That means a malicious `threadbox://` link cannot point the window at another host.
 */

/** A composer prefill parsed out of a `mailto:` URL. */
export interface ComposeIntent {
  to?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  body?: string;
}

/** Where the mail shell reads a deep-linked composer prefill from. */
export const COMPOSE_QUERY_FLAG = 'compose';

/** Route opened when there is nothing more specific to show. */
export const DEFAULT_ROUTE = '/mail/Inbox';

function decodeMailtoTargets(pathname: string): string {
  // `mailto:a@b.com,c@d.com` — the recipients live in the (opaque) pathname, percent-encoded.
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

/** Parse a `mailto:` URL into a composer prefill. Returns null when it is not a usable mailto. */
export function parseMailto(rawUrl: string): ComposeIntent | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'mailto:') return null;

  const params = url.searchParams;
  const to = [decodeMailtoTargets(url.pathname), params.get('to') ?? '']
    .filter((part) => part.trim().length > 0)
    .join(',');

  const intent: ComposeIntent = {};
  if (to) intent.to = to;
  const cc = params.get('cc');
  if (cc) intent.cc = cc;
  const bcc = params.get('bcc');
  if (bcc) intent.bcc = bcc;
  const subject = params.get('subject');
  if (subject) intent.subject = subject;
  const body = params.get('body');
  if (body) intent.body = body;
  return intent;
}

/** Build the in-app route (path + query) that opens the composer prefilled with `intent`. */
export function composeRoute(intent: ComposeIntent): string {
  const params = new URLSearchParams();
  params.set(COMPOSE_QUERY_FLAG, '1');
  for (const key of ['to', 'cc', 'bcc', 'subject', 'body'] as const) {
    const value = intent[key];
    if (value) params.set(key, value);
  }
  return `${DEFAULT_ROUTE}?${params.toString()}`;
}

/**
 * Resolve any OS-delivered link to an in-app route.
 *
 * Unknown or malformed input resolves to null rather than the inbox, so the caller can leave the
 * current view alone instead of yanking the user somewhere on a bad link.
 */
export function routeForDeepLink(rawUrl: string): string | null {
  const mailto = parseMailto(rawUrl);
  if (mailto) return composeRoute(mailto);

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${APP_PROTOCOL}:`) return null;

  // `threadbox://mail/Inbox` parses with host `mail` and pathname `/Inbox`; `threadbox:///mail/Inbox`
  // parses with an empty host. Rejoining both forms gives the same route.
  const path = `${url.hostname}${url.pathname}`.replace(/^\/+/, '');
  const route = path ? `/${path}` : DEFAULT_ROUTE;
  return `${route}${url.search}`;
}

/** Join an in-app route onto the configured server origin, rejecting anything that escapes it. */
export function resolveInApp(serverOrigin: string, route: string): string {
  const target = new URL(route, serverOrigin);
  const base = new URL(serverOrigin);
  return target.origin === base.origin
    ? target.toString()
    : new URL(DEFAULT_ROUTE, base).toString();
}
