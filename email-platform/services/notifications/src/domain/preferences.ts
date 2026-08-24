/**
 * Per-account browser-notification preferences (CAP-NTF).
 *
 * The platform asks the user to enable browser notifications ON EVERY LOGIN until they make a
 * decision that ends the asking. `promptState` records that decision and is the ONLY thing that can
 * silence the prompt permanently:
 *
 *  • `unset`     — never answered; ask on each login.
 *  • `dismissed` — chose "Not now"; ask again next login (a soft no, deliberately not sticky).
 *  • `enabled`   — accepted; the browser permission itself now governs, so we stop asking.
 *  • `never`     — chose "Don't ask again"; NEVER prompt again on any device.
 *
 * The choice is stored per ACCOUNT (not per device) so "don't ask again" follows the user to every
 * browser they sign in from — a per-device flag would re-nag them on their next machine.
 */

/** What the user has decided about being asked to enable browser notifications. */
export type PromptState = 'unset' | 'dismissed' | 'enabled' | 'never';

/** The answers the login prompt can produce, mapped 1:1 onto the sticky states above. */
export type PromptChoice = 'enabled' | 'dismissed' | 'never';

/**
 * Which notification categories the user wants. Every category defaults ON once enabled.
 *
 * These cover only what THIS service publishes. Chat message notifications are governed separately,
 * per conversation, by the chat service's own `notificationPref` — deliberately not duplicated here
 * as a global toggle that would silently disagree with the per-conversation setting.
 */
export interface NotificationCategories {
  /** A new email arriving in the user's mailbox. */
  mail: boolean;
  /** A huddle starting in a chat/channel, or a huddle/meeting invitation. */
  huddle: boolean;
}

/** A user's stored notification preferences. `email` is the normalized (lowercased) account key. */
export interface NotificationPrefs {
  email: string;
  promptState: PromptState;
  categories: NotificationCategories;
  /** ISO-8601 timestamp of the last change, for settings display and debugging. */
  updatedAt: string;
}

/** Lowercase + trim an account key so lookups never miss on casing. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const ALL_ON: NotificationCategories = { mail: true, huddle: true };

/** The preferences a user who has never answered the prompt starts with. */
export function defaultPrefs(email: string, now: Date): NotificationPrefs {
  return {
    email: normalizeEmail(email),
    promptState: 'unset',
    categories: { ...ALL_ON },
    updatedAt: now.toISOString(),
  };
}

const PROMPT_STATES: readonly PromptState[] = ['unset', 'dismissed', 'enabled', 'never'];

/**
 * Coerce a persisted record (possibly written by an older build, or hand-edited) into a valid
 * `NotificationPrefs`. Unknown/missing fields fall back to the safe default rather than throwing —
 * a corrupt row must never lock a user out of their own notification settings.
 */
export function normalizePrefs(raw: Partial<NotificationPrefs>, now: Date): NotificationPrefs {
  const email = normalizeEmail(raw.email ?? '');
  const promptState = PROMPT_STATES.includes(raw.promptState as PromptState)
    ? (raw.promptState as PromptState)
    : 'unset';
  const categories = raw.categories ?? ALL_ON;
  return {
    email,
    promptState,
    categories: {
      mail: categories.mail !== false,
      huddle: categories.huddle !== false,
    },
    updatedAt: raw.updatedAt ?? now.toISOString(),
  };
}

/**
 * Whether the login prompt may be shown to this user, for the login that began at
 * `sessionIssuedAt` (epoch ms).
 *
 * Two suppressions, and only two:
 *  • `never` — the explicit "Don't ask again", permanent and account-wide.
 *  • ANY answer already given during THIS session — otherwise "Not now" would come back on the very
 *    next page load, because the dialog's own state does not survive a reload. The requirement is
 *    one ask per LOGIN, not one per navigation.
 *
 * `enabled` is not itself a suppression across logins: the client gates on the live browser
 * permission, so a user who later revokes it in their browser is asked again rather than going
 * silently un-notified.
 */
export function mayPromptOnLogin(prefs: NotificationPrefs, sessionIssuedAt: number): boolean {
  if (prefs.promptState === 'never') return false;
  if (prefs.promptState === 'unset') return true;
  // Answered already? Only re-ask if that answer predates this login. An unreadable timestamp
  // (hand-edited or corrupt row) falls back to ASKING — going permanently silent would be the one
  // failure the user cannot discover or undo.
  const answeredAt = Date.parse(prefs.updatedAt);
  if (!Number.isFinite(answeredAt)) return true;
  return answeredAt < sessionIssuedAt;
}

/** Apply a prompt answer, returning a NEW prefs object (never mutates the input). */
export function withChoice(
  prefs: NotificationPrefs,
  choice: PromptChoice,
  now: Date,
): NotificationPrefs {
  return { ...prefs, promptState: choice, updatedAt: now.toISOString() };
}

/** Apply a partial category toggle, returning a NEW prefs object. */
export function withCategories(
  prefs: NotificationPrefs,
  patch: Partial<NotificationCategories>,
  now: Date,
): NotificationPrefs {
  return {
    ...prefs,
    categories: { ...prefs.categories, ...patch },
    updatedAt: now.toISOString(),
  };
}
