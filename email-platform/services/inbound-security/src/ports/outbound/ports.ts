import type { QuarantineEntry } from '../../domain/quarantine';
import type { Disposition } from '../../domain/disposition';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

/** A searchable record of every inbound disposition (SYS-INB-006). */
export interface DispositionLogEntry {
  id: string;
  messageId: string;
  from: string;
  to: string[];
  subject: string;
  disposition: Disposition;
  reasons: string[];
  at: Date;
}

export interface InboundStore {
  appendLog(entry: DispositionLogEntry): Promise<void>;
  searchLog(query: { text?: string; disposition?: Disposition }): Promise<DispositionLogEntry[]>;

  putQuarantine(entry: QuarantineEntry): Promise<void>;
  getQuarantine(id: string): Promise<QuarantineEntry | null>;
  listQuarantine(): Promise<QuarantineEntry[]>;
  /** Permanently drop a quarantine entry (retention expiry). Missing ids are a no-op. */
  removeQuarantine(id: string): Promise<void>;
}

/** SYS-INB-005 — hand-off to archival/journaling for retained inbound mail. */
export interface JournalPort {
  journal(messageId: string, disposition: Disposition): Promise<void>;
}

/** SYS-INB-009 — content-view justification logging for investigation tooling. */
export interface AuditPort {
  recordAccess(userId: string, messageId: string, justification: string, at: Date): Promise<void>;
}
