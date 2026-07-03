import type { AuditEntry } from '../../domain/audit';
import type { MailPolicy } from '../../domain/policy';

export interface Clock {
  now(): Date;
}

export interface PolicyStore {
  get(scope: string): Promise<MailPolicy | null>;
  set(scope: string, policy: MailPolicy): Promise<void>;
}

export interface AuditStore {
  append(entry: AuditEntry): Promise<void>;
  list(): Promise<AuditEntry[]>;
  last(): Promise<AuditEntry | null>;
}
