import type { AuditEntry } from '../../domain/audit';
import type { MailPolicy } from '../../domain/policy';
import type { AuditStore, Clock, PolicyStore } from '../../ports/outbound/stores';

export class InMemoryPolicyStore implements PolicyStore {
  private readonly byScope = new Map<string, MailPolicy>();
  async get(scope: string): Promise<MailPolicy | null> {
    return this.byScope.get(scope) ?? null;
  }
  async set(scope: string, policy: MailPolicy): Promise<void> {
    this.byScope.set(scope, policy);
  }
}

export class InMemoryAuditStore implements AuditStore {
  private readonly entries: AuditEntry[] = [];
  async append(entry: AuditEntry): Promise<void> {
    this.entries.push(entry);
  }
  async list(): Promise<AuditEntry[]> {
    return [...this.entries];
  }
  async last(): Promise<AuditEntry | null> {
    return this.entries[this.entries.length - 1] ?? null;
  }
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}
