import { ValidationError, NotFoundError } from '@email-platform/domain-core';
import {
  runPipeline,
  DEFAULT_PIPELINE_CONFIG,
  type InboundMessage,
  type PipelineConfig,
  type PipelineResult,
} from '../domain/pipeline';
import { release, deny, type QuarantineEntry, type ReviewerRoster } from '../domain/quarantine';
import type {
  Clock,
  IdGenerator,
  InboundStore,
  JournalPort,
  AuditPort,
  DispositionLogEntry,
} from '../ports/outbound/ports';
import type { Disposition } from '../domain/disposition';

export interface InboundDeps {
  store: InboundStore;
  clock: Clock;
  ids: IdGenerator;
  journal: JournalPort;
  audit: AuditPort;
  config: PipelineConfig;
  roster: ReviewerRoster;
  /**
   * Optional dynamic roster source consulted INSTEAD of the static `roster` when present. Lets a
   * composition root derive reviewers from a live directory (e.g. "every current admin's email")
   * rather than a list frozen at build time. Reviewer identifiers are compared verbatim by the
   * domain, so provider and callers must agree on one convention (this platform uses emails).
   */
  rosterProvider?: () => Promise<ReviewerRoster>;
  /** SYS-INB-005: retain inbound (incl. spam/quarantine) via journaling. */
  retainInbound: boolean;
}

export interface ProcessResult {
  disposition: Disposition;
  pipeline: PipelineResult;
  quarantineId?: string;
}

export class InboundSecurityService {
  constructor(private readonly deps: InboundDeps) {}

  /** Run the filter pipeline, persist disposition, and quarantine/journal as needed. */
  async process(msg: InboundMessage): Promise<ProcessResult> {
    const pipeline = runPipeline(msg, this.deps.config);
    const at = this.deps.clock.now();
    const reasons = pipeline.stages
      .filter((s) => s.disposition !== 'deliver')
      .map((s) => `${s.stage}:${s.reason}`);

    const log: DispositionLogEntry = {
      id: this.deps.ids.next('disp'),
      messageId: msg.id,
      from: msg.from,
      to: msg.to,
      subject: msg.subject,
      disposition: pipeline.disposition,
      reasons,
      at,
    };
    await this.deps.store.appendLog(log);

    if (this.deps.retainInbound) {
      await this.deps.journal.journal(msg.id, pipeline.disposition);
    }

    let quarantineId: string | undefined;
    if (pipeline.disposition === 'quarantine') {
      const entry: QuarantineEntry = {
        id: this.deps.ids.next('quar'),
        messageId: msg.id,
        reason: reasons.join('; ') || 'policy-match',
        state: 'pending_review',
        quarantinedAt: at,
      };
      await this.deps.store.putQuarantine(entry);
      quarantineId = entry.id;
    }

    return { disposition: pipeline.disposition, pipeline, quarantineId };
  }

  listQuarantine(): Promise<QuarantineEntry[]> {
    return this.deps.store.listQuarantine();
  }

  /**
   * Record a quarantine decided ELSEWHERE (the MX daemon runs the pipeline in its own process and
   * forwards held mail here for durable retention). Carries the envelope metadata reviewers need
   * and the retained-content reference that makes a later release an actual re-delivery.
   */
  async recordQuarantine(input: {
    messageId: string;
    reason: string;
    from?: string;
    to?: string[];
    subject?: string;
    contentRef?: string;
  }): Promise<QuarantineEntry> {
    if (!input.messageId.trim()) throw new ValidationError('messageId is required');
    if (!input.reason.trim()) throw new ValidationError('a quarantine reason is required');
    const entry: QuarantineEntry = {
      id: this.deps.ids.next('q'),
      messageId: input.messageId,
      reason: input.reason,
      state: 'pending_review',
      quarantinedAt: this.deps.clock.now(),
      ...(input.from ? { from: input.from } : {}),
      ...(input.to?.length ? { to: input.to } : {}),
      ...(input.subject !== undefined ? { subject: input.subject } : {}),
      ...(input.contentRef ? { contentRef: input.contentRef } : {}),
    };
    await this.deps.store.putQuarantine(entry);
    return entry;
  }

  /**
   * Drop quarantine entries older than the retention window (config `quarantineDays`, UI-QUAR's
   * 30-day expiry). Returns the removed entries so the caller can delete their retained content
   * blobs — the store never sees blob bytes.
   */
  async purgeExpiredQuarantine(olderThanDays: number): Promise<QuarantineEntry[]> {
    if (!Number.isFinite(olderThanDays) || olderThanDays <= 0) {
      throw new ValidationError('olderThanDays must be a positive number');
    }
    const cutoff = this.deps.clock.now().getTime() - olderThanDays * 24 * 60 * 60 * 1000;
    const expired = (await this.deps.store.listQuarantine()).filter(
      (e) => e.quarantinedAt.getTime() < cutoff,
    );
    for (const entry of expired) await this.deps.store.removeQuarantine(entry.id);
    return expired;
  }

  async releaseQuarantine(id: string, reviewer: string, note?: string): Promise<QuarantineEntry> {
    const entry = await this.requireEntry(id);
    const roster = await this.resolveRoster();
    const updated = release(entry, roster, reviewer, this.deps.clock.now(), note);
    await this.deps.store.putQuarantine(updated);
    return updated;
  }

  async denyQuarantine(id: string, reviewer: string, note?: string): Promise<QuarantineEntry> {
    const entry = await this.requireEntry(id);
    const roster = await this.resolveRoster();
    const updated = deny(entry, roster, reviewer, this.deps.clock.now(), note);
    await this.deps.store.putQuarantine(updated);
    return updated;
  }

  /** Dynamic roster wins over the static one so reviewer lists can follow the live directory. */
  private resolveRoster(): Promise<ReviewerRoster> {
    return this.deps.rosterProvider?.() ?? Promise.resolve(this.deps.roster);
  }

  /** SYS-INB-006: searchable disposition history / message tracing. */
  searchDispositions(query: {
    text?: string;
    disposition?: Disposition;
  }): Promise<DispositionLogEntry[]> {
    return this.deps.store.searchLog(query);
  }

  /** SYS-INB-009: investigation content view requires a recorded justification. */
  async viewForInvestigation(
    userId: string,
    messageId: string,
    justification: string,
  ): Promise<void> {
    if (!justification.trim()) {
      throw new ValidationError('a justification is required to view message content');
    }
    await this.deps.audit.recordAccess(userId, messageId, justification, this.deps.clock.now());
  }

  private async requireEntry(id: string): Promise<QuarantineEntry> {
    const entry = await this.deps.store.getQuarantine(id);
    if (!entry) throw new NotFoundError(`quarantine entry ${id} not found`);
    return entry;
  }
}

export { DEFAULT_PIPELINE_CONFIG };
