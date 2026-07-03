import type {
  ArchiveStore,
  HoldStore,
  Clock,
  IdGenerator,
  AuditExportPort,
} from '../../ports/outbound/ports';
import type { JournalRecord } from '../../domain/journal';
import type { LegalHold } from '../../domain/hold';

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

export class InMemoryArchiveStore implements ArchiveStore {
  private records = new Map<string, JournalRecord>();
  async put(record: JournalRecord): Promise<void> {
    this.records.set(record.id, record);
  }
  async get(id: string): Promise<JournalRecord | null> {
    return this.records.get(id) ?? null;
  }
  async all(): Promise<JournalRecord[]> {
    return [...this.records.values()];
  }
  async remove(id: string): Promise<void> {
    this.records.delete(id);
  }
}

export class InMemoryHoldStore implements HoldStore {
  private holds = new Map<string, LegalHold>();
  async put(hold: LegalHold): Promise<void> {
    this.holds.set(hold.id, hold);
  }
  async get(id: string): Promise<LegalHold | null> {
    return this.holds.get(id) ?? null;
  }
  async active(): Promise<LegalHold[]> {
    return [...this.holds.values()].filter((h) => h.active);
  }
  async all(): Promise<LegalHold[]> {
    return [...this.holds.values()];
  }
}

export class CapturingAuditExport implements AuditExportPort {
  readonly exports: { name: string; payload: unknown; ref: string }[] = [];
  async export(name: string, payload: unknown): Promise<string> {
    const ref = `export-${name}-${this.exports.length + 1}`;
    this.exports.push({ name, payload, ref });
    return ref;
  }
}
