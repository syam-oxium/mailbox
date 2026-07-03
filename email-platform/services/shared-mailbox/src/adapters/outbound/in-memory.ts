import type { SharedMailbox } from '../../domain/shared-mailbox';
import type { SharedConversation } from '../../domain/conversation';
import type { PresenceEntry } from '../../domain/presence';
import type { Clock, IdGenerator, RealtimePort, SmbRepo } from '../../ports/outbound/ports';

export class InMemorySmbRepo implements SmbRepo {
  private mailboxes = new Map<string, SharedMailbox>();
  private convos = new Map<string, SharedConversation>();
  private presenceList: PresenceEntry[] = [];

  async saveMailbox(mb: SharedMailbox) {
    this.mailboxes.set(mb.id, structuredClone(mb));
  }
  async getMailbox(id: string) {
    const m = this.mailboxes.get(id);
    return m ? structuredClone(m) : null;
  }
  async saveConversation(c: SharedConversation) {
    this.convos.set(c.id, structuredClone(c));
  }
  async getConversation(id: string) {
    const c = this.convos.get(id);
    return c ? structuredClone(c) : null;
  }
  async conversations(sharedMailboxId: string) {
    return [...this.convos.values()].filter((c) => c.sharedMailboxId === sharedMailboxId);
  }
  async presence() {
    return [...this.presenceList];
  }
  async setPresence(entry: PresenceEntry) {
    this.presenceList = this.presenceList.filter(
      (e) => !(e.conversationId === entry.conversationId && e.userId === entry.userId),
    );
    this.presenceList.push(entry);
  }
  async clearPresence(conversationId: string, userId: string) {
    this.presenceList = this.presenceList.filter(
      (e) => !(e.conversationId === conversationId && e.userId === userId),
    );
  }
}

export interface PublishedRealtime {
  type: string;
  payload: unknown;
  idempotencyKey: string;
}

/** In-process realtime hub: records published events. NATS WebSocket adapter is a drop-in swap. */
export class InProcessRealtime implements RealtimePort {
  readonly published: PublishedRealtime[] = [];
  private seen = new Set<string>();
  async publish(type: string, payload: unknown, idempotencyKey: string) {
    if (this.seen.has(idempotencyKey)) return;
    this.seen.add(idempotencyKey);
    this.published.push({ type, payload, idempotencyKey });
  }
}

export class SystemClock implements Clock {
  now() {
    return new Date();
  }
}

export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix = 'id') {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}
