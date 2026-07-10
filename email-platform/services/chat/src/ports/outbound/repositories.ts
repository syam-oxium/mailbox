import type { Conversation, ChatMessage, UserConversationState } from '../../domain/conversation';
import type { SidebarSection } from '../../domain/sidebar-section';
import type { ChatEventEnvelope } from '../../domain/events';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

/** Options for `listMessages`. `topLevelOnly` excludes thread replies from the channel timeline. */
export interface ListMessagesOptions {
  topLevelOnly?: boolean;
}

export interface ChatRepo {
  saveConversation(conversation: Conversation): Promise<void>;
  getConversation(id: string): Promise<Conversation | null>;
  /**
   * Hard-delete a conversation and EVERYTHING scoped to it: its messages + thread replies, and every
   * user's per-conversation state (starred/muted/hidden/section membership). Idempotent — deleting a
   * missing id is a no-op. Used by the channel-admin "Delete channel".
   */
  deleteConversation(id: string): Promise<void>;
  /** Channels the user can see (public or member) plus DMs the user is a member of. */
  listConversations(userEmail: string): Promise<Conversation[]>;
  saveMessage(message: ChatMessage): Promise<void>;
  getMessage(id: string): Promise<ChatMessage | null>;
  /**
   * Messages in a conversation, oldest first; `limit` keeps the most recent N. With
   * `opts.topLevelOnly` thread replies (those with a `threadParentId`) are excluded.
   */
  listMessages(
    conversationId: string,
    limit?: number,
    opts?: ListMessagesOptions,
  ): Promise<ChatMessage[]>;
  /** Replies under a parent message, oldest first; `limit` keeps the most recent N. */
  listThread(parentId: string, limit?: number): Promise<ChatMessage[]>;

  // Per-user, per-conversation state (starred/muted/read cursor) — separate keyed store.
  getUserState(email: string, conversationId: string): Promise<UserConversationState | null>;
  saveUserState(state: UserConversationState): Promise<void>;
  listUserStates(email: string): Promise<UserConversationState[]>;

  // Custom sidebar sections — the whole per-user list, keyed by normalized email (symmetric).
  listSidebarSections(email: string): Promise<SidebarSection[]>;
  saveSidebarSections(email: string, sections: SidebarSection[]): Promise<void>;
}

/**
 * Realtime fan-out for chat. `publish` emits a typed event envelope (§3.3) to every current
 * subscriber in this process; `subscribe` registers a listener and returns an unsubscribe function.
 * The default in-process adapter is a Node EventEmitter — a NATS/Redis adapter is a drop-in swap.
 */
export interface ChatRealtime {
  publish(event: ChatEventEnvelope): void;
  subscribe(listener: (event: ChatEventEnvelope) => void): () => void;
}

/**
 * Ephemeral presence port (§3.1: presence/typing are NEVER persisted). A user is "online" while they
 * keep sending heartbeats; the store expires them after a TTL of inactivity. The default in-memory
 * adapter is a `Map<email, lastSeenMs>`; a Redis-TTL adapter is a drop-in swap later. Backed by a
 * `Clock` so tests can advance time deterministically.
 */
export interface PresenceStore {
  /** Mark `email` as seen "now" (heartbeat). Idempotent; refreshes the TTL window. */
  heartbeat(email: string): void;
  /** Whether `email` was seen within the TTL window (i.e. is currently online). */
  isOnline(email: string): boolean;
  /** The normalized emails currently online (seen within the TTL window). */
  onlineEmails(): string[];
}
