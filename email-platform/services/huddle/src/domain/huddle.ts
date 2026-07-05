/**
 * Huddles (master ADR §4, huddle plan §3) — a huddle is a FACET of a Conversation: a Slack-style
 * in-channel/in-DM audio/video call. Additive and back-compatible — the huddle record lives in its
 * own store, no change to Conversation/ChatMessage on disk.
 *
 * Domain is pure: no IO, no clock, no randomness. Ids/timestamps are injected by the application,
 * exactly like the chat service. Every helper returns a NEW object — the input is never mutated.
 */

export type { HuddleKind };

/** A huddle rides a channel (many members) or a DM (exactly two), matching its Conversation. */
type HuddleKind = 'channel' | 'dm';

/**
 * Normalize an email for stable comparison/keys (lowercased, trimmed). Kept local so the pure huddle
 * domain has ZERO cross-service imports (the chat service owns its own identical helper); duplicating
 * this one-liner is what keeps dependency-cruiser's `no-cross-service-internals` rule green.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * One person's participation in a huddle. A row is APPENDED on join; `leftAt` is set on leave. A
 * re-join clears `leftAt` on the existing row (see {@link withParticipantJoined}) so the roster
 * never accumulates duplicate live rows for the same email.
 */
export interface HuddleParticipant {
  /** Normalized email. */
  email: string;
  joinedAt: string;
  /** Set on leave; a re-join clears this back to `undefined`. `undefined` => still in the call. */
  leftAt?: string;
  muted: boolean;
  video: boolean; // M2
  screensharing: boolean; // M3
}

export interface Huddle {
  id: string;
  conversationId: string;
  kind: HuddleKind;
  /** Normalized email of the participant who started the huddle. */
  startedBy: string;
  startedAt: string;
  participants: HuddleParticipant[];
  /** Set when the last participant leaves. `undefined`/absent => the huddle is still live. */
  endedAt?: string;
  /** The "🎧 Huddle started" system ChatMessage id (master §4.2), set by the service on create. */
  threadRootMessageId?: string;
}

/** The participants still in the call (`leftAt` unset). Returns a NEW array. */
export function activeParticipants(h: Huddle): HuddleParticipant[] {
  return h.participants.filter((p) => p.leftAt == null);
}

/** A huddle is active while it has not ended AND at least one participant is still in the call. */
export function isActive(h: Huddle): boolean {
  return h.endedAt == null && activeParticipants(h).length > 0;
}

/** Whether `email` (normalized) is currently an active participant of the huddle. */
export function isParticipant(h: Huddle, email: string): boolean {
  const me = normalizeEmail(email);
  return activeParticipants(h).some((p) => p.email === me);
}

/**
 * Immutably add `email` to the huddle as an active participant at `at`. Idempotent for a live row: a
 * re-join of someone who already left clears their `leftAt` (and un-ends the huddle) rather than
 * appending a duplicate; a re-join of someone still present is a no-op. Returns a NEW Huddle.
 */
export function withParticipantJoined(h: Huddle, email: string, at: string): Huddle {
  const me = normalizeEmail(email);
  const existing = h.participants.find((p) => p.email === me);
  if (existing && existing.leftAt == null) return h; // already active — nothing to do
  if (existing) {
    // Re-join: clear the prior leftAt on the SAME row, immutably; a re-join un-ends the huddle.
    const participants = h.participants.map((p) =>
      p.email === me ? { ...p, leftAt: undefined, joinedAt: at } : p,
    );
    return { ...h, participants, endedAt: undefined };
  }
  const participant: HuddleParticipant = {
    email: me,
    joinedAt: at,
    muted: false,
    video: false,
    screensharing: false,
  };
  return { ...h, participants: [...h.participants, participant], endedAt: undefined };
}

/**
 * Immutably mark `email` as having left at `at`. A no-op for someone who is not an active
 * participant. Does NOT set `endedAt` — the service decides that once no active participants remain
 * (so it can post the "Huddle ended" message with a clock-derived timestamp). Returns a NEW Huddle.
 */
export function withParticipantLeft(h: Huddle, email: string, at: string): Huddle {
  const me = normalizeEmail(email);
  const participants = h.participants.map((p) =>
    p.email === me && p.leftAt == null ? { ...p, leftAt: at } : p,
  );
  return { ...h, participants };
}

/** Immutably set the muted flag on an active participant. No-op for an unknown/left email. */
export function withMute(h: Huddle, email: string, muted: boolean): Huddle {
  const me = normalizeEmail(email);
  const participants = h.participants.map((p) =>
    p.email === me && p.leftAt == null ? { ...p, muted } : p,
  );
  return { ...h, participants };
}

/** Immutably set the video flag on an active participant (M2). No-op for an unknown/left email. */
export function withVideo(h: Huddle, email: string, video: boolean): Huddle {
  const me = normalizeEmail(email);
  const participants = h.participants.map((p) =>
    p.email === me && p.leftAt == null ? { ...p, video } : p,
  );
  return { ...h, participants };
}

/** Immutably set the screensharing flag on an active participant (M3). No-op for an unknown/left email. */
export function withScreenshare(h: Huddle, email: string, screensharing: boolean): Huddle {
  const me = normalizeEmail(email);
  const participants = h.participants.map((p) =>
    p.email === me && p.leftAt == null ? { ...p, screensharing } : p,
  );
  return { ...h, participants };
}

/**
 * Pure read-time upgrader: fill defaults for any missing/legacy field on a raw huddle so downstream
 * code never has to branch on absence, and normalize the participant emails. Returns a NEW object —
 * the input is never mutated. Mirrors chat's normalizeMessage/normalizeConversation.
 */
export function normalizeHuddle(raw: Huddle): Huddle {
  return {
    ...raw,
    startedBy: normalizeEmail(raw.startedBy),
    participants: (raw.participants ?? []).map((p) => ({
      ...p,
      email: normalizeEmail(p.email),
      muted: p.muted ?? false,
      video: p.video ?? false,
      screensharing: p.screensharing ?? false,
    })),
  };
}
