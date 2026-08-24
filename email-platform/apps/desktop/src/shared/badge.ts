/**
 * Unread-count presentation, shared by the macOS dock badge and the Windows taskbar overlay.
 *
 * Pure so the (fiddly) formatting rules are unit-tested rather than eyeballed on two operating
 * systems.
 */

/** Above this the badge shows "99+" — a four-digit count is unreadable at overlay size. */
export const BADGE_CAP = 99;

/** The dock/taskbar label for a count, or an empty string when the badge should be cleared. */
export function badgeLabel(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  const whole = Math.floor(count);
  return whole > BADGE_CAP ? `${BADGE_CAP}+` : String(whole);
}

/** Accessible description for the Windows taskbar overlay icon. */
export function badgeDescription(count: number): string {
  const label = badgeLabel(count);
  if (!label) return 'No unread messages';
  return count === 1 ? '1 unread message' : `${label} unread messages`;
}

/** Clamp an untrusted count coming from the renderer into a sane integer. */
export function sanitizeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.floor(value), 9999);
}
