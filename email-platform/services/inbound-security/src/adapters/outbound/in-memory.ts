import type {
  Clock,
  IdGenerator,
  InboundStore,
  JournalPort,
  AuditPort,
  DispositionLogEntry,
} from '../../ports/outbound/ports';
import type { QuarantineEntry } from '../../domain/quarantine';
import type { Disposition } from '../../domain/disposition';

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

export class InMemoryInboundStore implements InboundStore {
  private log: DispositionLogEntry[] = [];
  private quarantine = new Map<string, QuarantineEntry>();

  async appendLog(entry: DispositionLogEntry): Promise<void> {
    this.log.push(entry);
  }

  async searchLog(query: {
    text?: string;
    disposition?: Disposition;
  }): Promise<DispositionLogEntry[]> {
    const text = query.text?.toLowerCase();
    return this.log.filter((e) => {
      if (query.disposition && e.disposition !== query.disposition) return false;
      if (text) {
        const hay = `${e.from} ${e.to.join(' ')} ${e.subject} ${e.messageId}`.toLowerCase();
        if (!hay.includes(text)) return false;
      }
      return true;
    });
  }

  async putQuarantine(entry: QuarantineEntry): Promise<void> {
    this.quarantine.set(entry.id, entry);
  }

  async getQuarantine(id: string): Promise<QuarantineEntry | null> {
    return this.quarantine.get(id) ?? null;
  }

  async listQuarantine(): Promise<QuarantineEntry[]> {
    return [...this.quarantine.values()];
  }
}

export class CapturingJournal implements JournalPort {
  readonly journaled: { messageId: string; disposition: Disposition }[] = [];
  async journal(messageId: string, disposition: Disposition): Promise<void> {
    this.journaled.push({ messageId, disposition });
  }
}

export class CapturingAudit implements AuditPort {
  readonly accesses: { userId: string; messageId: string; justification: string; at: Date }[] = [];
  async recordAccess(
    userId: string,
    messageId: string,
    justification: string,
    at: Date,
  ): Promise<void> {
    this.accesses.push({ userId, messageId, justification, at });
  }
}
