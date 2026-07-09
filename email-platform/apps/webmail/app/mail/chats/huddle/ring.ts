import { displayName } from '@app/lib/ui-helpers';

/**
 * Pure helpers for "ring someone into a huddle" (Stage 2). The ring is delivered as a normal chat
 * message into the ringer↔target DM: it survives reload, rides the existing SSE + desktop-notification
 * pipeline, and renders a clickable "Join huddle" link. These builders/parsers are CLIENT-SAFE (no
 * node imports) so the server action composes the message and the chat client detects an inbound ring
 * (to show the live ringing banner) from the SAME definitions — no drift.
 */

/** The emoji marker every ring message opens with — the parser requires it so ordinary messages that
 * happen to contain a chats URL never trigger the ringing banner. */
const RING_MARK = '🎧';

/** The deep-link that opens a conversation AND auto-joins its huddle (`chats-view` honours `huddle=1`). */
export function huddleJoinUrl(conversationId: string): string {
  return `/mail/chats?c=${encodeURIComponent(conversationId)}&huddle=1`;
}

/** Minimal HTML-escape for text interpolated into the ring message. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Compose the ring message's HTML body. The caller passes it through `sanitizeEmailHtml` before
 * storing (the action layer owns sanitization); everything interpolated here is escaped anyway.
 */
export function buildRingMessageHtml(
  ringerEmail: string,
  channelName: string,
  conversationId: string,
): string {
  const who = escapeHtml(displayName(ringerEmail));
  const where = escapeHtml(`#${channelName}`);
  return (
    `<p>${RING_MARK} <strong>${who}</strong> is inviting you to join a huddle in ` +
    `<strong>${where}</strong> — <a href="${huddleJoinUrl(conversationId)}">Join huddle</a></p>`
  );
}

/** A detected inbound ring: which conversation's huddle the recipient is being asked to join. */
export interface HuddleRing {
  conversationId: string;
}

// Matches the join link inside a (sanitized) ring body. The sanitizer may re-serialize `&` as
// `&amp;`, so both separators are accepted. The id charset matches encodeURIComponent output.
const RING_LINK_RE = /\/mail\/chats\?c=([A-Za-z0-9%!'()*._~-]+)(?:&|&amp;)huddle=1/;

/**
 * Detect a ring in an inbound chat message body, or return null. Requires BOTH the 🎧 marker and the
 * auto-join link so ordinary conversation snippets never ring anyone's client.
 */
export function parseHuddleRing(body: string): HuddleRing | null {
  if (!body.includes(RING_MARK)) return null;
  const m = RING_LINK_RE.exec(body);
  if (!m || !m[1]) return null;
  try {
    return { conversationId: decodeURIComponent(m[1]) };
  } catch {
    return null;
  }
}
