/**
 * SYS-CHT-001 — Real-time chat. A Conversation is either a workspace `channel` (many members, or an
 * empty member list meaning "the whole workspace") or a 1:1 `dm` between exactly two members. A
 * ChatMessage is one line posted to a conversation.
 *
 * Domain is pure: no IO, no clock, no randomness. Ids/timestamps are injected by the application.
 */

export type ConversationKind = 'channel' | 'dm';

/** A public channel is visible to the whole workspace; a private one only to its members. */
export type ChannelVisibility = 'public' | 'private';

/**
 * How a message's `body` string should be interpreted (§ chat-composer-rich-content-plan D1).
 * `undefined` => 'text' (every legacy row): the body is plain text rendered by the XSS-safe
 * soft-renderer. `'html'` => the body is ALREADY-sanitized HTML (sanitized at the server-action
 * trust boundary) and is re-sanitized on render. A single `body` column carries both — the flag,
 * never a `<`-sniff, decides which path renders it.
 */
export type MessageFormat = 'text' | 'html';

export interface Conversation {
  id: string;
  kind: ConversationKind;
  /** Human label for a channel (e.g. "general"). DMs derive their title from the members. */
  name?: string;
  /** Channel: the visible members (empty = whole workspace). DM: the two participants. */
  memberEmails: string[];
  createdAt: string;

  // NEW — all optional; absence = legacy defaults (a legacy row deserializes them as `undefined`).
  /** `undefined` => 'public' (matches the legacy "empty members = everyone" behaviour). */
  visibility?: ChannelVisibility;
  topic?: string;
  description?: string;
  purpose?: string;
  /** Normalized creator email; `undefined` for the legacy #general seed. */
  createdBy?: string;
  /** ISO time the channel was archived; `null`/absent = active. */
  archivedAt?: string | null;
}

/**
 * A file/image attached to a message. `storageKey` points at the shared AttachmentBlobStore (S3 in
 * prod, file locally) — the same store mail uses — so chat never invents its own blob storage.
 */
export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  storageKey: string;
  width?: number;
  height?: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderEmail: string;
  /** Plain text OR already-sanitized HTML, per {@link format}. */
  body: string;
  createdAt: string;

  // NEW — all optional; a legacy row deserializes them as `undefined`.
  /**
   * Discriminates how {@link body} is interpreted (§ chat-composer-rich-content-plan D1). `undefined`
   * => 'text' (every legacy row) so pre-existing plain-text messages render unchanged with no
   * migration. `'html'` => the body is stored already-sanitized and re-sanitized on render.
   */
  format?: MessageFormat;
  /** emoji -> normalized emails who reacted with it. */
  reactions?: Record<string, string[]>;
  editedAt?: string | null;
  /** Soft delete: body is blanked on read but the row is kept for audit. */
  deletedAt?: string | null;
  /** Set => this message is a thread reply. `null`/absent => top-level. */
  threadParentId?: string | null;
  /** Denormalized on the PARENT message. */
  replyCount?: number;
  /** Denormalized on the parent: ISO time of the most recent reply. */
  lastReplyAt?: string;
  /** Normalized emails plus the 'channel'/'here' sentinels. */
  mentions?: string[];
  attachments?: Attachment[];
}

/** Per-user notification preference for a single conversation. */
export type NotificationPref = 'all' | 'mentions' | 'none';

/**
 * Per-user, per-conversation state (starred/muted/read cursor). Stored in a SEPARATE keyed file
 * (`chat-user-state.json`, key `${email}|${conversationId}`) so it never bloats the hot
 * conversations file. Unread/mention counts are DERIVED from this + message history, never stored.
 */
export interface UserConversationState {
  userEmail: string;
  conversationId: string;
  starred?: boolean;
  muted?: boolean;
  notificationPref?: NotificationPref;
  lastReadAt?: string;
  /** Tiebreaker when two messages share a timestamp. */
  lastReadMessageId?: string;
  /**
   * The custom sidebar section (see sidebar-section.ts) this conversation is filed under FOR THIS
   * USER. `null`/`undefined` = the default built-in group (Channels/DMs). Matches Slack: a sectioned
   * conversation is shown ONLY under its section, not in the default group.
   */
  sectionId?: string | null;
}

/** Normalize an email for stable comparison/keys (lowercased, trimmed). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * A stable, order-independent id for the 1:1 DM between two users, so `ensureDm(a, b)` and
 * `ensureDm(b, a)` resolve to the SAME conversation (idempotent). Emails are normalized and sorted
 * so the id is deterministic regardless of argument order or casing.
 */
export function dmId(a: string, b: string): string {
  const [x, y] = [normalizeEmail(a), normalizeEmail(b)].sort();
  return `dm:${x}|${y}`;
}

/** Trim a message body and collapse it to empty when it is only whitespace. */
export function sanitizeBody(body: string): string {
  return body.trim();
}

/**
 * Whether `conversation` is a public channel. A channel with `visibility === undefined` is treated
 * as public, which preserves the legacy "empty members = whole workspace" semantics: a legacy
 * #general row (no visibility key) stays visible to everyone. DMs are never public.
 */
export function isPublic(conversation: Conversation): boolean {
  return conversation.kind === 'channel' && (conversation.visibility ?? 'public') === 'public';
}

/**
 * Whether `userEmail` is an explicit member of `conversation` (independent of visibility). Public
 * channels track joiners here to drive the sidebar and notification fan-out without changing `canSee`.
 */
export function isMember(conversation: Conversation, userEmail: string): boolean {
  const me = normalizeEmail(userEmail);
  return conversation.memberEmails.some((m) => normalizeEmail(m) === me);
}

/**
 * Whether `userEmail` can see `conversation`: any public channel is visible to everyone; a private
 * channel or a DM is visible only to its listed members. Emails compare case-insensitively. This is
 * the single authorization invariant reused for both read and delivery filtering.
 */
export function canSee(conversation: Conversation, userEmail: string): boolean {
  if (isPublic(conversation)) return true;
  return isMember(conversation, userEmail);
}

/**
 * Pure read-time upgrader: fill defaults for any missing NEW field on a raw (possibly legacy)
 * conversation so downstream code never has to branch on absence. Returns a NEW object — the input
 * is never mutated. Legacy rows (no visibility/createdBy/archivedAt) come out with sane defaults:
 * a channel defaults to 'public' (matching `canSee`), a DM to 'private'.
 */
export function normalizeConversation(raw: Conversation): Conversation {
  return {
    ...raw,
    visibility: raw.visibility ?? (raw.kind === 'channel' ? 'public' : 'private'),
    archivedAt: raw.archivedAt ?? null,
  };
}

/**
 * Pure read-time upgrader for a raw (possibly legacy) message: default the collection/flag fields so
 * callers can rely on them. On soft-deleted rows the body is blanked on read (the original is kept
 * on disk for audit but never surfaced). Returns a NEW object — the input is never mutated.
 */
export function normalizeMessage(raw: ChatMessage): ChatMessage {
  const deletedAt = raw.deletedAt ?? null;
  return {
    ...raw,
    body: deletedAt ? '' : raw.body,
    // Legacy rows carry no `format`; they are plain text. Defaulting here means the render path can
    // branch on a concrete value and never has to sniff the body for HTML.
    format: raw.format ?? 'text',
    reactions: raw.reactions ?? {},
    editedAt: raw.editedAt ?? null,
    deletedAt,
    threadParentId: raw.threadParentId ?? null,
    replyCount: raw.replyCount ?? 0,
    mentions: raw.mentions ?? [],
    attachments: raw.attachments ?? [],
  };
}

/** A single roster entry for mention resolution: an email plus an optional short handle. */
export interface RosterEntry {
  email: string;
  handle?: string;
}

const MENTION_TOKEN = /@([A-Za-z0-9._%+-]+(?:@[A-Za-z0-9.-]+)?)/g;

/**
 * Pure mention parser. Extracts `@channel`/`@here` sentinels and resolves `@email`/`@handle` tokens
 * against the injected `roster` (so the domain stays free of IO). Returns a de-duplicated list of
 * normalized emails plus any sentinels, in first-seen order. Tokens that match no roster entry are
 * dropped (we never emit a mention for a stranger). Roster is injected — the caller loads it.
 */
export function parseMentions(body: string, roster: RosterEntry[]): string[] {
  const byHandle = new Map<string, string>();
  const byEmail = new Map<string, string>();
  for (const entry of roster) {
    const email = normalizeEmail(entry.email);
    byEmail.set(email, email);
    if (entry.handle) byHandle.set(entry.handle.trim().toLowerCase(), email);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (value: string): void => {
    if (seen.has(value)) return;
    seen.add(value);
    out.push(value);
  };
  for (const match of body.matchAll(MENTION_TOKEN)) {
    const token = match[1]?.toLowerCase() ?? '';
    if (token === 'channel' || token === 'here') {
      push(token);
      continue;
    }
    const resolved = byEmail.get(token) ?? byHandle.get(token);
    if (resolved) push(resolved);
  }
  return out;
}
