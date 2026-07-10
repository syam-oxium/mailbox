'use client';

import { useEffect } from 'react';

/**
 * The Phase-1 realtime event types delivered over SSE. Mirrors `ChatEventType` in `@email-platform/chat`
 * (§3.3) but kept as a local literal union so the client hook has no server import. Writes stay as
 * server actions (persist → publish); this hook is delivery-only.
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

/** A raw message as it rides inside a realtime envelope payload (server-normalized `ChatMessage`). */
export interface StreamMessage {
  id: string;
  conversationId: string;
  senderEmail: string;
  body: string;
  createdAt: string;
  /** `'html'` => the body is already-sanitized HTML; absent/'text' => plain text (legacy). */
  format?: 'text' | 'html';
  reactions?: Record<string, string[]>;
  editedAt?: string | null;
  deletedAt?: string | null;
  threadParentId?: string | null;
  replyCount?: number;
  lastReplyAt?: string | null;
  mentions?: string[];
  /** Snapshot of a forwarded message's source (§4.2), so a live inbound forward renders its card. */
  forwardedFrom?: {
    messageId: string;
    conversationId: string;
    senderEmail: string;
  } | null;
  /**
   * Attachments on a live inbound message. The server scrubs the blob `storageKey` before publishing
   * (see `stripAttachmentKeys`), so this carries only the per-attachment `id` (used to build the serve
   * URL) + render metadata — never the blob key.
   */
  attachments?: {
    id: string;
    filename: string;
    contentType: string;
    size: number;
    kind?: 'file' | 'image' | 'audio' | 'voice' | 'snippet' | 'canvas' | 'event';
    width?: number;
    height?: number;
    durationMs?: number;
    waveform?: number[];
  }[];
}

/** A raw conversation as it rides inside a `conversation.updated` envelope payload. */
export interface StreamConversation {
  id: string;
}

/**
 * Ephemeral typing payload (§3.3): `userEmail` started/stopped typing in `conversationId`. Rides
 * directly on the envelope's `payload` (not under `message`). Never persisted.
 */
export interface StreamTyping {
  conversationId: string;
  userEmail: string;
  isTyping: boolean;
}

/**
 * Ephemeral presence payload (§3.3): `userEmail` came `online` (or went offline). Workspace-global,
 * so the envelope carries no `conversationId`. Never persisted.
 */
export interface StreamPresence {
  userEmail: string;
  online: boolean;
}

/**
 * A typed realtime envelope as received over SSE (§3.3). The payload shape depends on `type`:
 * message.* / reaction.updated carry `{ message }`; conversation.updated carries `{ conversation }`;
 * `typing` and `presence` (Phase 3, ephemeral) carry their fields directly on the payload.
 */
export interface ChatEventEnvelope {
  v: 1;
  type: ChatEventType;
  id: string;
  ts: string;
  conversationId?: string;
  payload: {
    message?: StreamMessage;
    conversation?: StreamConversation;
    conversationId?: string;
    userEmail?: string;
    isTyping?: boolean;
    online?: boolean;
  };
}

/**
 * Callbacks the shell wires up to route each envelope type into optimistic state. The Phase-3
 * ephemeral handlers (`onTyping`, `onPresence`) are optional so pre-Phase-3 callers still type-check.
 */
export interface ChatSocketHandlers {
  onMessageCreated: (message: StreamMessage) => void;
  onMessageUpdated: (message: StreamMessage) => void;
  onMessageDeleted: (message: StreamMessage) => void;
  onReactionUpdated: (message: StreamMessage) => void;
  onConversationUpdated: (conversation: StreamConversation) => void;
  /** A channel was deleted for everyone (admin action) — drop it from the sidebar/close it if open. */
  onConversationDeleted?: (conversationId: string) => void;
  onTyping?: (typing: StreamTyping) => void;
  onPresence?: (presence: StreamPresence) => void;
}

/**
 * Subscribe to the shared SSE hub (`/api/chats/stream`) and fan each typed `ChatEventEnvelope` out to
 * the matching handler. EventSource auto-reconnects; the handlers dedupe by message id so replays are
 * harmless. Torn down on unmount. Keep the `handlers` object stable (memoized by the caller) so the
 * subscription is not needlessly re-created.
 */
export function useChatSocket(handlers: ChatSocketHandlers): void {
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const source = new EventSource('/api/chats/stream');
    source.onmessage = (event: MessageEvent<string>) => {
      try {
        const envelope = JSON.parse(event.data) as ChatEventEnvelope;
        routeEnvelope(envelope, handlers);
      } catch {
        /* ignore malformed frames (heartbeats are comment lines and never reach onmessage) */
      }
    };
    return () => source.close();
  }, [handlers]);
}

/** Pure router: dispatch one envelope to the handler for its `type`. Exported for unit testing. */
export function routeEnvelope(envelope: ChatEventEnvelope, handlers: ChatSocketHandlers): void {
  const message = envelope.payload?.message;
  const conversation = envelope.payload?.conversation;
  switch (envelope.type) {
    case 'message.created':
      if (message) handlers.onMessageCreated(message);
      return;
    case 'message.updated':
      if (message) handlers.onMessageUpdated(message);
      return;
    case 'message.deleted':
      if (message) handlers.onMessageDeleted(message);
      return;
    case 'reaction.updated':
      if (message) handlers.onReactionUpdated(message);
      return;
    case 'conversation.updated':
      if (conversation) handlers.onConversationUpdated(conversation);
      return;
    case 'conversation.deleted': {
      const conversationId =
        (envelope.payload as { conversationId?: string })?.conversationId ??
        envelope.conversationId;
      if (handlers.onConversationDeleted && conversationId) {
        handlers.onConversationDeleted(conversationId);
      }
      return;
    }
    case 'typing': {
      const { userEmail, isTyping } = envelope.payload;
      const conversationId = envelope.payload.conversationId ?? envelope.conversationId;
      if (handlers.onTyping && conversationId && userEmail !== undefined) {
        handlers.onTyping({ conversationId, userEmail, isTyping: Boolean(isTyping) });
      }
      return;
    }
    case 'presence': {
      const { userEmail, online } = envelope.payload;
      if (handlers.onPresence && userEmail !== undefined) {
        handlers.onPresence({ userEmail, online: Boolean(online) });
      }
      return;
    }
    default:
      return;
  }
}
