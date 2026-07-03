import { NotFoundError, ValidationError } from '@email-platform/domain-core';
import { classify, type JournalInput, type JournalRecord } from '../domain/journal';
import { effectiveRetention, isPurgeable, type RetentionRule } from '../domain/retention';
import { isUnderHold, type LegalHold } from '../domain/hold';
import type {
  ArchiveStore,
  HoldStore,
  Clock,
  IdGenerator,
  AuditExportPort,
  SearchQuery,
} from '../ports/outbound/ports';

export interface ComplianceDeps {
  store: ArchiveStore;
  holds: HoldStore;
  clock: Clock;
  ids: IdGenerator;
  auditExport: AuditExportPort;
  retentionRules: RetentionRule[];
  /** SYS-CMP-001: archival active. When false the service is dormant. */
  archivalEnabled: boolean;
}

export interface PurgeReport {
  scanned: number;
  purged: string[];
  retainedByHold: string[];
}

export interface ExportBundle {
  query: SearchQuery;
  count: number;
  records: JournalRecord[];
  exportRef: string;
}

export class ComplianceArchivalService {
  constructor(private readonly deps: ComplianceDeps) {}

  // SYS-CMP-001/003 — complete-capture journaling.
  async journal(input: JournalInput): Promise<JournalRecord> {
    if (!this.deps.archivalEnabled) {
      throw new ValidationError('archival service is not enabled');
    }
    const record: JournalRecord = {
      id: this.deps.ids.next('jr'),
      messageId: input.messageId,
      direction: input.direction,
      from: input.from,
      to: input.to,
      subject: input.subject,
      body: input.body,
      dataClasses: input.dataClasses ?? classify(input),
      journaledAt: this.deps.clock.now(),
    };
    await this.deps.store.put(record);
    return record;
  }

  // SYS-CMP-004 — eDiscovery search.
  async search(query: SearchQuery): Promise<JournalRecord[]> {
    const all = await this.deps.store.all();
    const keyword = query.keyword?.toLowerCase();
    return all.filter((r) => {
      if (query.custodian && ![r.from, ...r.to].includes(query.custodian)) return false;
      if (keyword && !`${r.subject} ${r.body}`.toLowerCase().includes(keyword)) return false;
      if (query.from && r.journaledAt.getTime() < query.from.getTime()) return false;
      if (query.to && r.journaledAt.getTime() > query.to.getTime()) return false;
      return true;
    });
  }

  // SYS-CMP-004 — eDiscovery export (dry-run capable).
  async exportSearch(query: SearchQuery, name = 'ediscovery'): Promise<ExportBundle> {
    const records = await this.search(query);
    const exportRef = await this.deps.auditExport.export(name, records);
    return { query, count: records.length, records, exportRef };
  }

  // SYS-CMP-004 — legal holds.
  async placeHold(input: {
    name: string;
    custodians?: string[];
    keyword?: string;
  }): Promise<LegalHold> {
    const hold: LegalHold = {
      id: this.deps.ids.next('hold'),
      name: input.name,
      custodians: input.custodians ?? [],
      keyword: input.keyword,
      active: true,
      createdAt: this.deps.clock.now(),
    };
    await this.deps.holds.put(hold);
    return hold;
  }

  async releaseHold(id: string): Promise<LegalHold> {
    const hold = await this.deps.holds.get(id);
    if (!hold) throw new NotFoundError(`hold ${id} not found`);
    const released: LegalHold = { ...hold, active: false, releasedAt: this.deps.clock.now() };
    await this.deps.holds.put(released);
    return released;
  }

  /**
   * SYS-CMP-002 — purge records past their longest applicable retention, but
   * never anything currently under a legal hold.
   */
  async purgeExpired(): Promise<PurgeReport> {
    const now = this.deps.clock.now();
    const all = await this.deps.store.all();
    const holds = await this.deps.holds.active();
    const report: PurgeReport = { scanned: all.length, purged: [], retainedByHold: [] };

    for (const record of all) {
      if (!isPurgeable(record, this.deps.retentionRules, now)) continue;
      if (isUnderHold(holds, record)) {
        report.retainedByHold.push(record.id);
        continue;
      }
      await this.deps.store.remove(record.id);
      report.purged.push(record.id);
    }
    return report;
  }

  /** Inspect the governing retention for a record (diagnostics / UI). */
  async retentionFor(id: string): Promise<ReturnType<typeof effectiveRetention>> {
    const record = await this.deps.store.get(id);
    if (!record) throw new NotFoundError(`record ${id} not found`);
    return effectiveRetention(record, this.deps.retentionRules);
  }

  // SYS-CMP-005 — export audit/journal data to a warehouse.
  async exportAudit(name = 'audit-warehouse'): Promise<string> {
    const all = await this.deps.store.all();
    return this.deps.auditExport.export(name, all);
  }
}
