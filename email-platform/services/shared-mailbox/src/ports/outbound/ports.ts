import type { SharedMailbox } from '../../domain/shared-mailbox';
import type { SharedConversation } from '../../domain/conversation';
import type { PresenceEntry } from '../../domain/presence';

export interface Clock {
  now(): Date;
}
export interface IdGenerator {
  next(prefix?: string): string;
}

export interface SmbRepo {
  saveMailbox(mb: SharedMailbox): Promise<void>;
  getMailbox(id: string): Promise<SharedMailbox | null>;
  saveConversation(c: SharedConversation): Promise<void>;
  getConversation(id: string): Promise<SharedConversation | null>;
  conversations(sharedMailboxId: string): Promise<SharedConversation[]>;
  presence(): Promise<PresenceEntry[]>;
  setPresence(entry: PresenceEntry): Promise<void>;
  clearPresence(conversationId: string, userId: string): Promise<void>;
}

/** Realtime fan-out (NATS WebSocket in prod; in-process hub in dev). */
export interface RealtimePort {
  publish(type: string, payload: unknown, idempotencyKey: string): Promise<void>;
}
