/**
 * Standalone meetings (CAP-HDL, Meet-style) — a huddle that is NOT a facet of a chat Conversation.
 * A Meeting is a durable, shareable "room name": it carries a short human code (`abc-defg-hjk`),
 * optional title/schedule, and the creator. The live call itself is still an ordinary Huddle whose
 * `conversationId` lives in the reserved `meeting:` namespace, so the whole signaling/SFU stack is
 * reused unchanged; the ChatBridge side effect is skipped for this namespace (there is no chat
 * thread to post into). Outside guests join with a server-minted guest identity in the reserved
 * `@guest.meet` domain — a synthetic address that can never collide with a real mailbox — and are
 * flagged "unverified" in the roster. Pure module: no clock, no randomness, no node imports.
 */

import { normalizeEmail } from './huddle';

/** The reserved conversation-id namespace for standalone meetings. */
export const MEETING_CONVERSATION_PREFIX = 'meeting:';

/** The reserved (invalid, non-routable) email domain for guest identities. */
export const GUEST_EMAIL_DOMAIN = 'guest.meet';

/**
 * A standalone meeting "room". `code` is the primary key and the whole join credential for the
 * shareable link (like a Meet code) — unguessable enough at ~10^15 combinations, and the guest
 * surface never enumerates codes. Ended/past meetings are retained (history), the store is small.
 */
export interface Meeting {
  /** The human join code, `xxx-yyyy-zzz` (lowercase a–z), unique. */
  code: string;
  /** Optional human title ("Design sync"). */
  title?: string;
  /** Normalized email of the creator (always an org member — guests can never create). */
  createdBy: string;
  /** ISO creation time. */
  createdAt: string;
  /** ISO start time when the meeting was scheduled for later; absent for instant/ad-hoc links. */
  scheduledFor?: string;
}

/** The Huddle `conversationId` for a meeting code (`meeting:abc-defg-hjk`). */
export function meetingConversationId(code: string): string {
  return `${MEETING_CONVERSATION_PREFIX}${code}`;
}

/** Whether a huddle `conversationId` is in the standalone-meeting namespace. */
export function isMeetingConversationId(conversationId: string): boolean {
  return conversationId.startsWith(MEETING_CONVERSATION_PREFIX);
}

/** The meeting code inside a `meeting:` conversation id, or null when not a meeting id. */
export function meetingCodeFromConversationId(conversationId: string): string | null {
  if (!isMeetingConversationId(conversationId)) return null;
  const code = conversationId.slice(MEETING_CONVERSATION_PREFIX.length);
  return code.length > 0 ? code : null;
}

/** Strict shape of a stored/minted meeting code: three lowercase-letter groups, 3-4-3. */
const MEETING_CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

/** Whether `code` is a well-formed meeting code (no lookup — shape only). */
export function isValidMeetingCode(code: string): boolean {
  return MEETING_CODE_RE.test(code);
}

/**
 * Normalize whatever a user pasted into the "enter a code or link" box down to a bare meeting code:
 * accepts the bare code (any case, surrounding whitespace), a full share URL (`https://host/meet/
 * abc-defg-hjk`), or a path (`/meet/abc-defg-hjk`) — mirroring Meet's join box. Returns the
 * canonical lowercase code, or null when nothing code-shaped is found.
 */
export function normalizeMeetingCode(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  // Take the last path-ish segment so both URLs and bare codes reduce to one candidate.
  const withoutQuery = raw.split(/[?#]/)[0] ?? '';
  const segments = withoutQuery.split('/').filter((s) => s.length > 0);
  const candidate = segments[segments.length - 1] ?? withoutQuery;
  return isValidMeetingCode(candidate) ? candidate : null;
}

/** Whether an email is a synthetic guest identity minted for a meeting join. */
export function isGuestEmail(email: string): boolean {
  return normalizeEmail(email).endsWith(`@${GUEST_EMAIL_DOMAIN}`);
}

/** Build the synthetic guest identity email for a minted guest id (`guest-<id>@guest.meet`). */
export function buildGuestEmail(guestId: string): string {
  return `guest-${guestId}@${GUEST_EMAIL_DOMAIN}`;
}

/** Max length a guest display name is truncated to (UI + wire hygiene). */
export const GUEST_NAME_MAX_LENGTH = 60;

/**
 * Sanitize a guest-entered display name: collapse whitespace, strip control characters, cap the
 * length. Returns null when nothing displayable remains — the join form requires a real name.
 */
export function sanitizeGuestName(input: string): string | null {
  const cleaned = input
    // eslint-disable-next-line no-control-regex -- deliberately strip raw control chars from user input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, GUEST_NAME_MAX_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Read-time upgrader mirroring `normalizeHuddle`: normalizes emails, drops malformed rows. */
export function normalizeMeeting(meeting: Meeting): Meeting {
  return {
    ...meeting,
    code: meeting.code.trim().toLowerCase(),
    createdBy: normalizeEmail(meeting.createdBy),
  };
}
