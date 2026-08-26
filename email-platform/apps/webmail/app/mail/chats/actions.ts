'use server';

import { revalidatePath } from 'next/cache';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import {
  parseMentions,
  canSee,
  normalizeEmail,
  type Attachment,
  type ChannelVisibility,
  type ChatMessage,
  type MessageFormat,
  type NotificationPref,
  type RosterEntry,
} from '@email-platform/chat';
import { sanitizeEmailHtml, chatMarkdownToHtml, isSafeLinkUrl } from '@email-platform/ui';
import type { PartStat } from '@email-platform/calendar';
import { randomBytes } from 'node:crypto';
import { buildAttachments } from '@app/lib/chat-attachment-refs';
import type { AttachmentDraftRef } from '@app/lib/chat-attachments';
import { buildEventIcs, type EventDraftInput } from '@app/lib/chat-event-ics';
import { buildChatEventInvite } from '@app/lib/chat-event-invites';
import { signUploadToken } from '@app/lib/chat-upload-token';
import { displayName } from '@app/lib/ui-helpers';
import { toAttachmentVM } from './view-models';
import type { AttachmentVM, MessageVM, ThreadSummaryVM } from './view-models';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Revalidate the chats route so the server-rendered history/sidebar stays fresh after a mutation. */
function revalidateChats(): void {
  revalidatePath('/mail/chats');
}

/**
 * The workspace roster for mention resolution. Loaded from the identity directory so `parseMentions`
 * (pure, no IO) can resolve `@email` tokens. Users have no short handle yet, so only the email maps.
 */
async function loadRoster(): Promise<RosterEntry[]> {
  const users = await platform.identity.service.listUsers();
  return users.map((u) => ({ email: u.email }));
}

/** How a client composer wants its body stored: plain text, or the composer's inline-mark markdown. */
export type ComposerFormat = 'text' | 'markdown';

/**
 * The trust boundary for message bodies (§ rich-content plan D2/D3). For a `'markdown'` body it
 * transforms the composer's inline marks to HTML, sanitizes that HTML with the shared
 * `sanitizeEmailHtml`, and stores it with `format: 'html'`. Mentions are parsed from a plain-text
 * source (D3): the ORIGINAL markdown text, whose `@email` tokens are intact and never HTML. A plain
 * `'text'` body is passed through unchanged (no `format` stored), preserving the legacy path exactly.
 * Never trusts the client's flag — a `'markdown'` claim always goes through sanitize-at-boundary.
 */
function prepareBody(
  rawBody: string,
  format: ComposerFormat | undefined,
): { stored: string; mentionSource: string; format?: MessageFormat } {
  const body = rawBody ?? '';
  if (format !== 'markdown') return { stored: body, mentionSource: body };
  const html = sanitizeEmailHtml(chatMarkdownToHtml(body));
  return { stored: html, mentionSource: body, format: 'html' };
}

/**
 * Post a message to a conversation as the signed-in user. Mentions are computed here from the
 * identity roster (kept out of the domain) and passed to the service. When the composer sends
 * `format: 'markdown'`, the body is transformed to sanitized HTML at this boundary (D2) and stored
 * with `format: 'html'`; mentions are parsed from the plain-text source (D3). Attachments (if any) are
 * rebuilt from verified upload tokens (`buildAttachments`) — the empty-body send is allowed when at
 * least one attachment is present. Sending publishes a message.created envelope to the realtime hub so
 * live SSE subscribers receive it immediately; revalidating keeps the server-rendered history fresh.
 * The sender is ALWAYS platform.owner (the signed-in user) — never a client-supplied value.
 */
export async function sendChatMessage(
  conversationId: string,
  body: string,
  opts?: { format?: ComposerFormat; attachments?: AttachmentDraftRef[] },
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const attachments = buildAttachments(conversationId, platform.owner, opts?.attachments);
    const { stored, mentionSource, format } = prepareBody(body, opts?.format);
    const mentions = parseMentions(mentionSource, await loadRoster());
    await platform.chat.sendMessage(conversationId, platform.owner, stored, {
      mentions,
      ...(format ? { format } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
    });
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Calendar events (S9 — WhatsApp-style "Event" attachment) ─────────────────────────────────────

/** Fixed content-type for a chat event's stored `.ics` (the allowlist caps `text/calendar` at 256KB). */
const EVENT_CONTENT_TYPE = 'text/calendar';

/** Result of {@link createEventAttachmentAction}: an opaque upload token + the composer's draft hints. */
export interface CreateEventAttachmentResult {
  ok: boolean;
  message?: string;
  /** The signed upload token to attach through the normal draft→send path (never a raw storageKey). */
  token?: string;
  filename?: string;
  contentType?: string;
  size?: number;
}

/**
 * Create a calendar "event" attachment from the compose modal (S9) and hand the composer a signed upload
 * token — the SAME token shape `/api/chats/attachments` mints — so an event rides the identical
 * draft→send path as a file or voice note and no raw `storageKey` ever reaches the client. Authorizes
 * exactly like the upload route: the creator must be able to `canSee` the target conversation (a
 * non-member gets a 404-style result, never leaking existence). The `.ics` is validated + serialized by
 * the pure `buildEventIcs` (organizer is ALWAYS `platform.owner`); the bytes go to the shared blob store
 * (which MINTS the `att_...` key), and the token binds that key to (conversation, uploader).
 */
export async function createEventAttachmentAction(
  conversationId: string,
  input: EventDraftInput,
): Promise<CreateEventAttachmentResult> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const me = platform.owner;
    // Ownership binding at creation (mirrors the upload route): the creator must see the conversation.
    // A 404-style message so a non-member cannot probe conversation existence.
    const conversation = await platform.chat.getConversation(conversationId);
    if (!conversation || !canSee(conversation, me)) {
      return { ok: false, message: 'Conversation not found.' };
    }

    const uid = `chat-evt-${randomBytes(9).toString('base64url')}@chat.local`;
    const built = buildEventIcs(input, me, displayName(me), uid);
    if (!built.ok) return { ok: false, message: built.message };

    const bytes = new TextEncoder().encode(built.ics);
    const stored = await platform.blobs.put(bytes, {
      contentType: EVENT_CONTENT_TYPE,
      filename: built.filename,
    });

    // The client receives ONLY an opaque token — never the raw storageKey — redeemed at send exactly
    // like an uploaded file, so the confused-deputy fix holds for events too.
    const token = signUploadToken(
      {
        storageKey: stored.id,
        conversationId,
        uploader: normalizeEmail(me),
        filename: built.filename,
        contentType: EVENT_CONTENT_TYPE,
        size: stored.size,
      },
      Date.now(),
    );

    return {
      ok: true,
      token,
      filename: built.filename,
      contentType: EVENT_CONTENT_TYPE,
      size: stored.size,
    };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** The three user-facing RSVP choices → iCalendar participation statuses (mirrors the mail invite flow). */
const CHAT_RSVP: Record<string, PartStat> = {
  yes: 'ACCEPTED',
  maybe: 'TENTATIVE',
  no: 'DECLINED',
};

/**
 * RSVP to a calendar event attached to a chat message (S9). Re-reads the stored `.ics` server-side
 * (never trusting a client payload), gated by `getMessageForViewer` so only a viewer who can see the
 * conversation may respond — a missing message OR an unauthorized viewer both surface as an identical
 * "not found", never leaking existence. Upserts the event into the responder's calendar via the same
 * calendar port mail uses and emails the organizer an iTIP REPLY. Idempotent per (message, attachment).
 * The responder is ALWAYS the signed-in owner — never a client-supplied value.
 */
export async function respondToChatInvite(
  messageId: string,
  attachmentId: string,
  response: 'yes' | 'maybe' | 'no',
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  const partstat = CHAT_RSVP[response];
  if (!partstat) return { ok: false, message: 'Invalid response.' };
  try {
    const me = platform.owner;
    const message = await platform.chat.getMessageForViewer(messageId, me);
    if (!message || message.deletedAt) return { ok: false, message: 'Invitation not found.' };
    const meta = message.attachments?.find((a) => a.id === attachmentId);
    if (!meta || !meta.storageKey || meta.kind !== 'event') {
      return { ok: false, message: 'Invitation not found.' };
    }
    const blob = await platform.blobs.get(meta.storageKey);
    if (!blob) return { ok: false, message: 'Invitation content is unavailable.' };
    const ics = new TextDecoder().decode(blob.bytes);
    await platform.calendar.respondToInvitation(platform.calendarId, me, ics, partstat);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Create a workspace channel (public by default; pass `{ visibility: 'private' }`) and return its id. */
export async function createChannel(
  name: string,
  opts?: { visibility?: ChannelVisibility },
): Promise<{ ok: boolean; id?: string }> {
  if (!getActor()) return { ok: false };
  try {
    const channel = await platform.chat.createChannel(
      name,
      platform.owner,
      opts?.visibility ? { visibility: opts.visibility } : undefined,
    );
    revalidateChats();
    return { ok: true, id: channel.id };
  } catch {
    return { ok: false };
  }
}

/** Find-or-create the 1:1 DM between the signed-in user and another user; returns its id. */
export async function startDm(otherEmail: string): Promise<{ ok: boolean; id?: string }> {
  if (!getActor()) return { ok: false };
  try {
    const dm = await platform.chat.ensureDm(platform.owner, otherEmail);
    revalidateChats();
    return { ok: true, id: dm.id };
  } catch {
    return { ok: false };
  }
}

// ── Reactions ──────────────────────────────────────────────────────────────────────────────────

/** Toggle-on the signed-in user's reaction with `emoji` on a message (publishes reaction.updated). */
export async function addReaction(
  conversationId: string,
  messageId: string,
  emoji: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.addReaction(conversationId, messageId, emoji, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Toggle-off the signed-in user's reaction with `emoji` on a message (publishes reaction.updated). */
export async function removeReaction(
  conversationId: string,
  messageId: string,
  emoji: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.removeReaction(conversationId, messageId, emoji, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Edit / delete ────────────────────────────────────────────────────────────────────────────

/** Edit one of the signed-in user's own messages (author-only in the service; publishes updated). */
export async function editMessage(
  messageId: string,
  body: string,
  opts?: { format?: ComposerFormat },
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    // Edits go through the same markdown→sanitized-HTML boundary as sends, so a formatted message
    // round-trips (its edit box holds markdown) instead of being down-converted to raw-HTML-as-text.
    const { stored, format } = prepareBody(body, opts?.format);
    await platform.chat.editMessage(
      messageId,
      platform.owner,
      stored,
      format ? { format } : undefined,
    );
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Soft-delete one of the signed-in user's own messages (author-only; publishes message.deleted). */
export async function deleteMessage(messageId: string): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.deleteMessage(messageId, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Pins (§4.1 — conversation-shared) ──────────────────────────────────────────────────────────

/** Pin a message to its conversation for everyone who can see it (any member; publishes updated). */
export async function pinMessageAction(
  conversationId: string,
  messageId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.pinMessage(conversationId, messageId, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Unpin a message from its conversation (any member; idempotent; publishes conversation.updated). */
export async function unpinMessageAction(
  conversationId: string,
  messageId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.unpinMessage(conversationId, messageId, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Read a conversation's pinned messages for the pinned-items panel (§4.1). Authorizes via `canSee` on
 * the conversation — a caller who cannot see it gets `ok:false` rather than any pinned content.
 * Read-only; no revalidation. Each message is serialized to `MessageVM` (all marked `pinned: true`).
 */
export async function listPinnedAction(
  conversationId: string,
): Promise<{ ok: boolean; pinned?: MessageVM[]; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const me = platform.owner;
    const conversation = await platform.chat.getConversation(conversationId);
    if (!conversation || !canSee(conversation, me)) {
      return { ok: false, message: 'You cannot view these pins.' };
    }
    const pinnedIds = new Set(conversation.pinnedMessageIds ?? []);
    const pinned = await platform.chat.listPinnedMessages(conversationId);
    return {
      ok: true,
      pinned: await Promise.all(pinned.map((m) => toMessageVM(m, me, pinnedIds))),
    };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Forwarding (§4.2) ────────────────────────────────────────────────────────────────────────

/**
 * Forward a message into another conversation as the signed-in user, with an optional note as the new
 * message's body (empty is allowed — the quote card is the payload). The forwarder must be able to see
 * BOTH the source and the destination (enforced in the service). Returns the new message id.
 */
export async function forwardMessageAction(
  messageId: string,
  targetConversationId: string,
  note?: string,
): Promise<{ ok: boolean; id?: string; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const forwarded = await platform.chat.forwardMessage(
      messageId,
      targetConversationId,
      platform.owner,
      note,
    );
    revalidateChats();
    return { ok: true, id: forwarded.id };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Bookmarks (§4.3 — conversation-shared) ─────────────────────────────────────────────────────

/**
 * Add a bookmark chip to a conversation. The URL is guarded at THIS trust boundary against dangerous
 * schemes (`javascript:`/`vbscript:`/`data:`) via the shared `isSafeLinkUrl` — the same guard message
 * links use — before the service normalizes/persists it. Any member may add; publishes updated.
 */
export async function addBookmarkAction(
  conversationId: string,
  label: string,
  url: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    if (!isSafeLinkUrl(url)) return { ok: false, message: 'That link is not allowed.' };
    await platform.chat.addBookmark(conversationId, label, url, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Remove a bookmark from a conversation by id (any member; idempotent; publishes updated). */
export async function removeBookmarkAction(
  conversationId: string,
  bookmarkId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.removeBookmark(conversationId, bookmarkId, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Threads ──────────────────────────────────────────────────────────────────────────────────

/**
 * Post a threaded reply under `parentId` as the signed-in user; returns the new reply's id. A
 * `format: 'markdown'` reply is transformed to sanitized HTML at this boundary (D2), exactly like
 * `sendChatMessage`.
 */
export async function replyInThread(
  parentId: string,
  body: string,
  opts?: { format?: ComposerFormat },
): Promise<{ ok: boolean; id?: string; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const { stored, format } = prepareBody(body, opts?.format);
    const reply = await platform.chat.replyInThread(parentId, platform.owner, stored, {
      ...(format ? { format } : {}),
    });
    revalidateChats();
    return { ok: true, id: reply.id };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Aggregate a message's `reactions` map into `{ emoji, count, mine }[]` for the signed-in user. */
function reactionsFor(message: ChatMessage, me: string): MessageVM['reactions'] {
  const meNorm = normalizeEmail(me);
  return Object.entries(message.reactions ?? {})
    .map(([emoji, emails]) => ({
      emoji,
      count: emails.length,
      mine: emails.some((e) => normalizeEmail(e) === meNorm),
    }))
    .filter((r) => r.count > 0);
}

/**
 * Serialize a domain `ChatMessage` into the client `MessageVM` for the signed-in user. `pinnedIds` (a
 * conversation's `pinnedMessageIds`) sets the row's pin flag; when omitted the message reads as
 * unpinned (thread replies aren't surfaced in the pin panel). `forwardedFrom` carries a resolved
 * original-sender name for the quote card.
 */
/**
 * Base attachment VM, enriched with the parsed invitation when it is a chat event (S9). Non-event
 * attachments are returned unchanged (no blob read); an event whose `.ics` doesn't parse falls back to
 * the plain base VM so the row degrades to a download card rather than breaking.
 */
async function toAttachmentVMFor(
  messageId: string,
  a: Attachment,
  viewer: string,
): Promise<AttachmentVM> {
  const base = toAttachmentVM(messageId, a);
  if (a.kind !== 'event') return base;
  const calendarInvite = await buildChatEventInvite(a, viewer);
  return calendarInvite ? { ...base, calendarInvite } : base;
}

async function toMessageVM(
  message: ChatMessage,
  me: string,
  pinnedIds?: Set<string>,
): Promise<MessageVM> {
  const meNorm = normalizeEmail(me);
  // A soft-deleted message shows neither body nor attachments (the body is already blanked on read).
  const attachments =
    message.deletedAt || !message.attachments?.length
      ? undefined
      : await Promise.all(message.attachments.map((a) => toAttachmentVMFor(message.id, a, me)));
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderEmail: message.senderEmail,
    senderName: displayName(message.senderEmail),
    body: message.body,
    format: message.format ?? 'text',
    createdAt: message.createdAt,
    mine: normalizeEmail(message.senderEmail) === meNorm,
    reactions: reactionsFor(message, me),
    editedAt: message.editedAt ?? null,
    deletedAt: message.deletedAt ?? null,
    threadParentId: message.threadParentId ?? null,
    replyCount: message.replyCount ?? 0,
    lastReplyAt: message.lastReplyAt ?? null,
    mentions: message.mentions ?? [],
    pinned: pinnedIds?.has(message.id) ?? false,
    forwardedFrom: message.forwardedFrom
      ? {
          messageId: message.forwardedFrom.messageId,
          conversationId: message.forwardedFrom.conversationId,
          senderEmail: message.forwardedFrom.senderEmail,
          senderName: displayName(message.forwardedFrom.senderEmail),
        }
      : null,
    ...(attachments ? { attachments } : {}),
  };
}

/**
 * Read a thread's replies (oldest first), each serialized to `MessageVM`. The parent is already held
 * client-side (it came from server-rendered, already-authorized history), so only the replies are
 * fetched here. Authorizes via `canSee` on the caller-supplied `conversationId` — a caller who cannot
 * see the conversation gets `ok:false` rather than any reply content. Read-only; no revalidation.
 */
export async function listThreadAction(
  parentId: string,
  conversationId: string,
): Promise<{ ok: boolean; replies?: MessageVM[]; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const me = platform.owner;
    const conversation = await platform.chat.getConversation(conversationId);
    if (!conversation || !canSee(conversation, me)) {
      return { ok: false, message: 'You cannot view this thread.' };
    }
    const pinnedIds = new Set(conversation.pinnedMessageIds ?? []);
    const replies = await platform.chat.listThread(parentId);
    return {
      ok: true,
      replies: await Promise.all(replies.map((r) => toMessageVM(r, me, pinnedIds))),
    };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * A modest list of threads the signed-in user participates in: parent messages (with at least one
 * reply) in conversations the user can see, where the user authored the parent, replied under it, or
 * was @-mentioned in it. Newest activity first, capped so the Threads view stays cheap. Read-only.
 * Deliberately simple (§5 Phase 3) — a small linear scan over the user's visible conversations.
 */
export async function listUserThreadsAction(): Promise<{
  ok: boolean;
  threads?: ThreadSummaryVM[];
  message?: string;
}> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const me = platform.owner;
    const meNorm = normalizeEmail(me);
    const conversations = await platform.chat.listConversations(me);
    const summaries: ThreadSummaryVM[] = [];

    for (const conversation of conversations) {
      // Top-level messages that have replies are thread parents.
      const parents = (
        await platform.chat.listMessages(conversation.id, 200, { topLevelOnly: true })
      ).filter((m) => (m.replyCount ?? 0) > 0 && !m.deletedAt);

      for (const parent of parents) {
        const authored = normalizeEmail(parent.senderEmail) === meNorm;
        const mentioned = (parent.mentions ?? []).some((e) => normalizeEmail(e) === meNorm);
        let replied = false;
        if (!authored) {
          const replies = await platform.chat.listThread(parent.id);
          replied = replies.some((r) => normalizeEmail(r.senderEmail) === meNorm);
        }
        if (!authored && !replied && !mentioned) continue;

        summaries.push({
          parentId: parent.id,
          conversationId: conversation.id,
          conversationTitle: conversation.name?.trim() || conversation.kind,
          conversationKind: conversation.kind,
          senderName: displayName(parent.senderEmail),
          snippet: parent.body.slice(0, 140),
          replyCount: parent.replyCount ?? 0,
          lastReplyAt: parent.lastReplyAt ?? parent.createdAt,
        });
      }
    }

    // Newest activity first, capped.
    summaries.sort((a, b) => b.lastReplyAt.localeCompare(a.lastReplyAt));
    return { ok: true, threads: summaries.slice(0, 50) };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Channel management ─────────────────────────────────────────────────────────────────────────

/** Rename a channel (member/creator only in the service; publishes conversation.updated). */
export async function renameChannel(
  conversationId: string,
  name: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.renameChannel(conversationId, name, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Set a channel's topic (member/creator only; publishes conversation.updated). */
export async function setChannelTopic(
  conversationId: string,
  topic: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.setTopic(conversationId, topic, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Set a channel's description (member/creator only; publishes conversation.updated). */
export async function setChannelDescription(
  conversationId: string,
  description: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.setDescription(conversationId, description, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Change a channel's visibility. Public→private snapshots the current viewers so nobody loses access;
 * we pass the identity roster so a public channel's whole-workspace audience is preserved as members.
 */
export async function setChannelVisibility(
  conversationId: string,
  visibility: ChannelVisibility,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const roster = (await loadRoster()).map((r) => r.email);
    await platform.chat.setVisibility(conversationId, visibility, platform.owner, roster);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Archive a channel (member/creator only; publishes conversation.updated). */
export async function archiveChannel(
  conversationId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.archiveChannel(conversationId, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Admin "Delete channel": hard-delete the channel for EVERYONE (creator/admin only). The service
 * gates authorization and publishes `conversation.deleted` so every member's sidebar drops it live.
 */
export async function deleteChannel(
  conversationId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.deleteChannel(conversationId, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * "Delete chat for me" (channels AND DMs): hide the conversation from the signed-in user's own
 * sidebar. Per-user only — everyone else keeps it. Pass `hidden: false` to un-hide.
 */
export async function setConversationHidden(
  conversationId: string,
  hidden: boolean,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.setHidden(conversationId, platform.owner, hidden);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Membership ─────────────────────────────────────────────────────────────────────────────────

/** Join a public channel as the signed-in user (idempotent; publishes conversation.updated). */
export async function joinChannel(
  conversationId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.joinChannel(conversationId, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Add coworkers to a channel by email (any member may add; publishes conversation.updated). */
export async function addMembers(
  conversationId: string,
  emails: string[],
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.addMembers(conversationId, emails, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Remove a member from a channel by email (member/creator only; publishes conversation.updated). */
export async function removeMember(
  conversationId: string,
  email: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.removeMember(conversationId, email, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Leave a channel as the signed-in user (idempotent; publishes conversation.updated). */
export async function leaveChannel(
  conversationId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.leaveChannel(conversationId, platform.owner);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Per-user state ─────────────────────────────────────────────────────────────────────────────

/** Star / unstar a conversation for the signed-in user (per-user state; no realtime fan-out). */
export async function setStarred(
  conversationId: string,
  starred: boolean,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.setStarred(conversationId, platform.owner, starred);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Mute / unmute a conversation for the signed-in user (per-user state; no realtime fan-out). A muted
 * conversation still tracks unread counts but the UI raises no badge/desktop notification (§3.4).
 */
export async function setChannelMuted(
  conversationId: string,
  muted: boolean,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.setMuted(conversationId, platform.owner, muted);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Set the per-conversation notification preference for the signed-in user: 'all' (every message),
 * 'mentions' (only @-mentions), or 'none'. Per-user state; no realtime fan-out.
 */
export async function setChannelNotificationPref(
  conversationId: string,
  pref: NotificationPref,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.setNotificationPref(conversationId, platform.owner, pref);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Custom sidebar sections (Slack "Create section") ─────────────────────────────────────────────

/** Create a custom sidebar section for the signed-in user (validated name; ordered after existing). */
export async function createSectionAction(
  name: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.createSidebarSection(platform.owner, name);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Rename one of the signed-in user's custom sections (validated name). */
export async function renameSectionAction(
  sectionId: string,
  name: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.renameSidebarSection(platform.owner, sectionId, name);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Delete one of the signed-in user's custom sections; the service moves every conversation filed under
 * it back to its default group (clearing each `sectionId`) so nothing is orphaned.
 */
export async function deleteSectionAction(
  sectionId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.deleteSidebarSection(platform.owner, sectionId);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * File a conversation under a custom section for the signed-in user; `null` moves it back to the
 * default group. A non-null section must belong to the user (enforced in the service).
 */
export async function moveConversationToSectionAction(
  conversationId: string,
  sectionId: string | null,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.moveConversationToSection(platform.owner, conversationId, sectionId);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Collapse / expand one of the signed-in user's custom sections (persisted per-user). Cheap, so it
 * still revalidates the route to keep the server-rendered sidebar in sync.
 */
export async function setSectionCollapsedAction(
  sectionId: string,
  collapsed: boolean,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.setSidebarSectionCollapsed(platform.owner, sectionId, collapsed);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Read state (Phase 2) ─────────────────────────────────────────────────────────────────────────

/**
 * Advance the signed-in user's read cursor in a conversation to "now" (optionally recording the last
 * read message id as a same-timestamp tiebreaker). Clears the conversation's unread/mention badge.
 * Revalidates so the server-rendered sidebar re-derives its unread summary. The actor is ALWAYS the
 * signed-in owner — never a client-supplied value.
 */
export async function markReadAction(
  conversationId: string,
  upToMessageId?: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.markRead(conversationId, platform.owner, upToMessageId);
    revalidateChats();
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// ── Ephemeral signals (Phase 3 — typing / presence; NEVER persisted, NO revalidation) ────────────

/**
 * Publish a typing signal for the signed-in user in a conversation (§3.3). Debounced client-side;
 * this is high-frequency and EPHEMERAL, so it intentionally does NOT `revalidateChats()`. The service
 * authorizes via `canSee` and publishes a `typing` envelope the SSE route delivers to the other
 * members. The typer is ALWAYS the signed-in owner — never a client-supplied value.
 */
export async function setTypingAction(
  conversationId: string,
  isTyping: boolean,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.setTyping(conversationId, platform.owner, isTyping);
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Record a presence heartbeat for the signed-in user (§3.3). Called on an interval by the client
 * while the tab is open; EPHEMERAL, so it does NOT `revalidateChats()`. On an offline→online
 * transition the service publishes a `presence` envelope the SSE route fans to users who share a
 * conversation. The subject is ALWAYS the signed-in owner — never a client-supplied value.
 */
export async function heartbeatAction(): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.chat.heartbeat(platform.owner);
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}
