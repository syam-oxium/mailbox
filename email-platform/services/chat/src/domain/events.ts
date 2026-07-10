/**
 * SYS-CHT-001 — Typed realtime event envelope (§3.3). Every server→client realtime event is wrapped
 * in a versioned envelope so the delivery channel (SSE today, WebSocket later) is agnostic to the
 * payload shape and can dedupe by `id`. The domain stays pure: envelope ids and timestamps are
 * injected by the application, exactly like message ids.
 */
import { stripAttachmentKeys, type Conversation, type ChatMessage } from './conversation';

/**
 * The server→client event types. Phase 1 delivers the durable message/reaction/conversation events;
 * Phase 3 adds the two EPHEMERAL signals — `typing` and `presence` — which are published to the same
 * realtime port but NEVER persisted (no repo write backs them).
 */
export type ChatEventType =
  | 'message.created'
  | 'message.updated'
  | 'message.deleted'
  | 'reaction.updated'
  | 'conversation.updated'
  | 'conversation.deleted'
  | 'typing'
  | 'presence';

export interface ChatEventEnvelope<T = unknown> {
  /** Envelope schema version; bumped only on a breaking wire change. */
  v: 1;
  type: ChatEventType;
  /** Unique per event, used by clients to dedupe / ack. */
  id: string;
  /** ISO server time the event was published. */
  ts: string;
  /** Scope for per-connection authorization and fan-out; absent for global events. */
  conversationId?: string;
  payload: T;
}

export interface MessageCreatedPayload {
  message: ChatMessage;
}
export interface MessageUpdatedPayload {
  message: ChatMessage;
}
export interface MessageDeletedPayload {
  message: ChatMessage;
}
export interface ReactionUpdatedPayload {
  message: ChatMessage;
}
export interface ConversationUpdatedPayload {
  conversation: Conversation;
}

/**
 * A channel was hard-deleted by its admin (§ delete). The conversation no longer exists, so the SSE
 * route CANNOT re-look-it-up to authorize delivery — the recipients are SNAPSHOTTED here at publish
 * time: `wasPublic` (deliver to every connected user) or `memberEmails` (deliver to those members
 * only). Clients drop the conversation from their sidebar and navigate away if it was open.
 */
export interface ConversationDeletedPayload {
  conversationId: string;
  wasPublic: boolean;
  memberEmails: string[];
}

/** Ephemeral typing signal: `userEmail` started/stopped typing in `conversationId`. Never persisted. */
export interface TypingPayload {
  conversationId: string;
  userEmail: string;
  isTyping: boolean;
}

/** Ephemeral presence signal: `userEmail` came online or went offline. Never persisted. */
export interface PresencePayload {
  userEmail: string;
  online: boolean;
}

/** Common id/ts inputs injected by the application (kept out of the pure factories' concerns). */
export interface EnvelopeMeta {
  id: string;
  ts: string;
}

function envelope<T>(
  type: ChatEventType,
  meta: EnvelopeMeta,
  conversationId: string | undefined,
  payload: T,
): ChatEventEnvelope<T> {
  return {
    v: 1,
    type,
    id: meta.id,
    ts: meta.ts,
    ...(conversationId ? { conversationId } : {}),
    payload,
  };
}

// Every message-bearing event scrubs the server-only `storageKey` from attachments before it goes on the
// realtime wire — the key must never reach a client (see `stripAttachmentKeys`). The `conversationId`
// scope is read before scrubbing (it is unaffected).
export function messageCreatedEvent(
  meta: EnvelopeMeta,
  message: ChatMessage,
): ChatEventEnvelope<MessageCreatedPayload> {
  return envelope('message.created', meta, message.conversationId, {
    message: stripAttachmentKeys(message),
  });
}

export function messageUpdatedEvent(
  meta: EnvelopeMeta,
  message: ChatMessage,
): ChatEventEnvelope<MessageUpdatedPayload> {
  return envelope('message.updated', meta, message.conversationId, {
    message: stripAttachmentKeys(message),
  });
}

export function messageDeletedEvent(
  meta: EnvelopeMeta,
  message: ChatMessage,
): ChatEventEnvelope<MessageDeletedPayload> {
  return envelope('message.deleted', meta, message.conversationId, {
    message: stripAttachmentKeys(message),
  });
}

export function reactionUpdatedEvent(
  meta: EnvelopeMeta,
  message: ChatMessage,
): ChatEventEnvelope<ReactionUpdatedPayload> {
  return envelope('reaction.updated', meta, message.conversationId, {
    message: stripAttachmentKeys(message),
  });
}

export function conversationUpdatedEvent(
  meta: EnvelopeMeta,
  conversation: Conversation,
): ChatEventEnvelope<ConversationUpdatedPayload> {
  return envelope('conversation.updated', meta, conversation.id, { conversation });
}

/**
 * A channel-deleted envelope. Built from the conversation BEFORE it is removed so it can snapshot the
 * recipients (see {@link ConversationDeletedPayload}). `wasPublic` is passed by the caller since the
 * public/legacy rule lives in the domain `isPublic`.
 */
export function conversationDeletedEvent(
  meta: EnvelopeMeta,
  conversation: Conversation,
  wasPublic: boolean,
): ChatEventEnvelope<ConversationDeletedPayload> {
  return envelope('conversation.deleted', meta, conversation.id, {
    conversationId: conversation.id,
    wasPublic,
    memberEmails: conversation.memberEmails,
  });
}

/**
 * Ephemeral typing envelope, scoped to `conversationId` so delivery is filtered by `canSee` exactly
 * like a message. Published to the realtime port but never persisted.
 */
export function typingEvent(
  meta: EnvelopeMeta,
  conversationId: string,
  userEmail: string,
  isTyping: boolean,
): ChatEventEnvelope<TypingPayload> {
  return envelope('typing', meta, conversationId, { conversationId, userEmail, isTyping });
}

/**
 * Ephemeral presence envelope. Presence is workspace-global (no conversation scope), so the delivery
 * layer fans it to every connection. Published to the realtime port but never persisted.
 */
export function presenceEvent(
  meta: EnvelopeMeta,
  userEmail: string,
  online: boolean,
): ChatEventEnvelope<PresencePayload> {
  return envelope('presence', meta, undefined, { userEmail, online });
}
