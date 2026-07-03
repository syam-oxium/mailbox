import type { JournalRecord } from '../../domain/journal';
import type { LegalHold } from '../../domain/hold';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export interface SearchQuery {
  custodian?: string;
  keyword?: string;
  from?: Date;
  to?: Date;
}

export interface ArchiveStore {
  put(record: JournalRecord): Promise<void>;
  get(id: string): Promise<JournalRecord | null>;
  all(): Promise<JournalRecord[]>;
  remove(id: string): Promise<void>;
}

export interface HoldStore {
  put(hold: LegalHold): Promise<void>;
  get(id: string): Promise<LegalHold | null>;
  active(): Promise<LegalHold[]>;
  all(): Promise<LegalHold[]>;
}

/** SYS-CMP-005 — export audit/journal data to an external warehouse. */
export interface AuditExportPort {
  export(name: string, payload: unknown): Promise<string>;
}
