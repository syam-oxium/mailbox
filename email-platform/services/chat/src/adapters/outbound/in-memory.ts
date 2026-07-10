import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import {
  canSee,
  normalizeConversation,
  normalizeEmail,
  normalizeMessage,
  type Conversation,
  type ChatMessage,
  type UserConversationState,
} from '../../domain/conversation';
import { normalizeSidebarSection, type SidebarSection } from '../../domain/sidebar-section';
import type { ChatEventEnvelope } from '../../domain/events';
import type {
  ChatRepo,
  ChatRealtime,
  Clock,
  IdGenerator,
  ListMessagesOptions,
  PresenceStore,
} from '../../ports/outbound/repositories';

/** Composite key for per-user, per-conversation state. */
function userStateKey(email: string, conversationId: string): string {
  return `${normalizeEmail(email)}|${conversationId}`;
}

const byCreatedAtThenId = (a: ChatMessage, b: ChatMessage): number =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

/**
 * Collision-resistant id generator for PRODUCTION (mirrors the mailbox's RandomIds). A sequential
 * counter is unsafe over a PERSISTED chat repo: it resets to 1 on every restart, so new ids collide
 * with already-stored ones — proven live when two sidebar sections both minted `section-1` across a
 * redeploy and every custom section rendered the same channels. The same hazard applies to message
 * and channel ids. SequentialIds is kept for deterministic tests only.
 */
export class RandomIds implements IdGenerator {
  next(prefix: string): string {
    return `${prefix}-${randomUUID()}`;
  }
}

export class InMemoryChatRepo implements ChatRepo {
  private conversations = new Map<string, Conversation>();
  private messages = new Map<string, ChatMessage>();
  private userStates = new Map<string, UserConversationState>();
  private sidebarSections = new Map<string, SidebarSection[]>();

  async saveConversation(conversation: Conversation): Promise<void> {
    this.conversations.set(conversation.id, conversation);
  }
  async deleteConversation(id: string): Promise<void> {
    this.conversations.delete(id);
    for (const [mid, m] of this.messages) if (m.conversationId === id) this.messages.delete(mid);
    const suffix = `|${id}`;
    for (const key of this.userStates.keys()) if (key.endsWith(suffix)) this.userStates.delete(key);
  }
  async getConversation(id: string): Promise<Conversation | null> {
    const c = this.conversations.get(id);
    return c ? normalizeConversation(c) : null;
  }
  async listConversations(userEmail: string): Promise<Conversation[]> {
    return [...this.conversations.values()]
      .map(normalizeConversation)
      .filter((c) => canSee(c, userEmail));
  }
  async saveMessage(message: ChatMessage): Promise<void> {
    // Keyed by id so an edit/delete (re-save under the same id) overwrites in place.
    this.messages.set(message.id, message);
  }
  async getMessage(id: string): Promise<ChatMessage | null> {
    const m = this.messages.get(id);
    return m ? normalizeMessage(m) : null;
  }
  async listMessages(
    conversationId: string,
    limit?: number,
    opts?: ListMessagesOptions,
  ): Promise<ChatMessage[]> {
    const all = [...this.messages.values()]
      .map(normalizeMessage)
      .filter((m) => m.conversationId === conversationId)
      .filter((m) => (opts?.topLevelOnly ? !m.threadParentId : true))
      .sort(byCreatedAtThenId);
    return limit != null && limit >= 0 ? all.slice(-limit) : all;
  }
  async listThread(parentId: string, limit?: number): Promise<ChatMessage[]> {
    const all = [...this.messages.values()]
      .map(normalizeMessage)
      .filter((m) => m.threadParentId === parentId)
      .sort(byCreatedAtThenId);
    return limit != null && limit >= 0 ? all.slice(-limit) : all;
  }

  async getUserState(email: string, conversationId: string): Promise<UserConversationState | null> {
    return this.userStates.get(userStateKey(email, conversationId)) ?? null;
  }
  async saveUserState(state: UserConversationState): Promise<void> {
    this.userStates.set(userStateKey(state.userEmail, state.conversationId), state);
  }
  async listUserStates(email: string): Promise<UserConversationState[]> {
    const me = normalizeEmail(email);
    return [...this.userStates.values()].filter((s) => normalizeEmail(s.userEmail) === me);
  }

  async listSidebarSections(email: string): Promise<SidebarSection[]> {
    // Return normalized COPIES so callers can never mutate the stored list.
    return (this.sidebarSections.get(normalizeEmail(email)) ?? []).map(normalizeSidebarSection);
  }
  async saveSidebarSections(email: string, sections: SidebarSection[]): Promise<void> {
    // Store a defensive copy so a later caller mutation to the passed array can't leak in.
    this.sidebarSections.set(normalizeEmail(email), [...sections]);
  }
}

/** How long (ms) after the last heartbeat a user is still considered online (~45s per §3.1). */
export const PRESENCE_TTL_MS = 45_000;

/**
 * In-memory presence store (ephemeral — never persisted). Tracks the last time each normalized email
 * was seen via `heartbeat`; a user is online while that timestamp is within `PRESENCE_TTL_MS`. Clock
 * is injected so tests can advance time deterministically. A Redis-TTL adapter is a drop-in swap.
 */
export class InMemoryPresenceStore implements PresenceStore {
  private readonly lastSeen = new Map<string, number>();

  constructor(
    private readonly clock: Clock = new SystemClock(),
    private readonly ttlMs: number = PRESENCE_TTL_MS,
  ) {}

  heartbeat(email: string): void {
    this.lastSeen.set(normalizeEmail(email), this.clock.now().getTime());
  }

  isOnline(email: string): boolean {
    const seen = this.lastSeen.get(normalizeEmail(email));
    if (seen == null) return false;
    return this.clock.now().getTime() - seen < this.ttlMs;
  }

  onlineEmails(): string[] {
    const nowMs = this.clock.now().getTime();
    const out: string[] = [];
    for (const [email, seen] of this.lastSeen) {
      if (nowMs - seen < this.ttlMs) out.push(email);
    }
    return out.sort();
  }
}

/**
 * In-process realtime hub backed by a Node EventEmitter. `publish` emits to every current listener;
 * `subscribe` registers a listener and returns an unsubscribe function. A single shared instance
 * fans a message out to every connected client of THIS process (one Next.js standalone node), which
 * is how the SSE route and the send action deliver live messages to the same subscribers.
 */
export class InProcessChatRealtime implements ChatRealtime {
  private readonly emitter = new EventEmitter();
  private static readonly EVENT = 'chat:event';

  constructor() {
    // Many SSE connections subscribe at once; lift the default 10-listener warning cap.
    this.emitter.setMaxListeners(0);
  }

  publish(event: ChatEventEnvelope): void {
    this.emitter.emit(InProcessChatRealtime.EVENT, event);
  }

  subscribe(listener: (event: ChatEventEnvelope) => void): () => void {
    this.emitter.on(InProcessChatRealtime.EVENT, listener);
    return () => {
      this.emitter.off(InProcessChatRealtime.EVENT, listener);
    };
  }
}
