/**
 * Where the shell is allowed to navigate, and what has to go to the user's real browser instead.
 *
 * This is the single most security-relevant decision in the app: whatever loads INSIDE the window
 * inherits the session cookie, the granted camera/microphone permissions and the preload bridge. So
 * the rule is deliberately narrow — only the configured server's own origin stays in-app. Anything
 * else (a link in an email, an OAuth consent screen, a phishing redirect) is handed to the OS
 * browser, where it is just another untrusted page.
 *
 * Pure functions with no Electron imports, so the policy can be exhaustively unit-tested.
 */

/** What the shell should do with a navigation or window-open request. */
export type NavigationDecision = 'allow-in-app' | 'open-externally' | 'block';

/** Schemes we are willing to hand to the operating system's default handler. */
const EXTERNAL_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:', 'sms:']);

function sameOrigin(url: URL, origin: string): boolean {
  try {
    return url.origin === new URL(origin).origin;
  } catch {
    return false;
  }
}

/**
 * Decide what to do with a target URL.
 *
 * `serverOrigin` is the configured Threadbox origin. `internalSchemes` are the app's own local
 * surfaces (the offline/error page and the preload bundle) which load from `file:` in production
 * and `http://localhost` while developing.
 */
export function decideNavigation(
  rawUrl: string,
  serverOrigin: string,
  options: { allowFileUrls?: boolean } = {},
): NavigationDecision {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'block';
  }

  // The app's own bundled pages (error screen, settings) — only ever loaded by us.
  if (url.protocol === 'file:') return options.allowFileUrls ? 'allow-in-app' : 'block';

  // `devtools:`, `chrome:`, `blob:`, `data:` and friends must never be navigated to from a link.
  if (!EXTERNAL_SCHEMES.has(url.protocol)) return 'block';

  if ((url.protocol === 'http:' || url.protocol === 'https:') && sameOrigin(url, serverOrigin)) {
    return 'allow-in-app';
  }

  return 'open-externally';
}

/**
 * Whether a URL may be handed to the OS via `shell.openExternal`. Mirrors `decideNavigation` but is
 * checked again at the call site: `openExternal` can launch arbitrary applications, so it gets its
 * own gate rather than trusting an earlier decision to have been made correctly.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    return EXTERNAL_SCHEMES.has(new URL(rawUrl).protocol);
  } catch {
    return false;
  }
}
