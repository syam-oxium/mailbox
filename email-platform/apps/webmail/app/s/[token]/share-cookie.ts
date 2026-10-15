/**
 * The unlock grant for a password-protected share lives in an httpOnly cookie named after the
 * link's own token, so one browser can hold grants for several links at once and a grant can
 * never be read by page scripts. The value is a server-minted secret (never the password), and
 * it is replayed on the page and on downloads — which is why the cookie is path `/`.
 *
 * Shared by the page, the unlock action and the download route; keep it free of server-only
 * imports so all three can read it.
 */
export function shareCookieName(token: string): string {
  return `ep_share_${token}`;
}

/** Twelve hours: long enough to read a shared folder, short enough that a shared PC forgets. */
export const SHARE_GRANT_MAX_AGE_SECONDS = 60 * 60 * 12;
