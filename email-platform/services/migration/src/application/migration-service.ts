import { NotFoundError } from '@email-platform/domain-core';
import {
  canCutover,
  defaultScope,
  startPilot,
  verifyPilot,
  type MigrationJob,
  type PilotVerification,
  type SourceSystem,
} from '../domain/migration-job';
import {
  foldInSource,
  type AuthStackState,
  type SendingSource,
  type FoldResult,
} from '../domain/sending-sources';
import {
  relayAllowed,
  evaluateScopes,
  type RelayPolicy,
  type RelayAttempt,
  type ScopeRequest,
} from '../domain/relay-and-scopes';

export interface IdGenerator {
  next(prefix: string): string;
}

export interface MigrationDeps {
  ids: IdGenerator;
  authStack: AuthStackState;
  relayPolicy: RelayPolicy;
}

export class MigrationService {
  private jobs = new Map<string, MigrationJob>();
  private authStack: AuthStackState;

  constructor(private readonly deps: MigrationDeps) {
    this.authStack = deps.authStack;
  }

  // SYS-INT-001
  planJob(source: SourceSystem, totalMailboxes: number): MigrationJob {
    const job: MigrationJob = {
      id: this.deps.ids.next('mig'),
      source,
      scope: defaultScope(source),
      state: 'planned',
      totalMailboxes,
      migrated: 0,
      pilotMailboxes: [],
      verifiedPilot: false,
      cutoverAllowed: false,
    };
    this.jobs.set(job.id, job);
    return job;
  }

  startPilot(jobId: string, mailboxes: string[]): MigrationJob {
    const job = startPilot(this.require(jobId), mailboxes);
    this.jobs.set(job.id, job);
    return job;
  }

  verifyPilot(jobId: string, result: PilotVerification): MigrationJob {
    const job = verifyPilot(this.require(jobId), result);
    this.jobs.set(job.id, job);
    return job;
  }

  cutover(jobId: string): MigrationJob {
    const job = this.require(jobId);
    if (!canCutover(job)) {
      throw new NotFoundError('cutover blocked: pilot not verified');
    }
    const done: MigrationJob = {
      ...job,
      state: 'completed',
      migrated: job.totalMailboxes,
    };
    this.jobs.set(done.id, done);
    return done;
  }

  // SYS-INT-002 — fold a new sending source into the auth stack.
  foldSendingSource(source: SendingSource): FoldResult {
    const result = foldInSource(this.authStack, source);
    if (result.ok) this.authStack = result.nextState;
    return result;
  }

  authStackState(): AuthStackState {
    return this.authStack;
  }

  // SYS-INT-003
  checkRelay(attempt: RelayAttempt): boolean {
    return relayAllowed(this.deps.relayPolicy, attempt);
  }

  // SYS-INT-004
  authorizeScopes(request: ScopeRequest) {
    return evaluateScopes(request);
  }

  private require(id: string): MigrationJob {
    const job = this.jobs.get(id);
    if (!job) throw new NotFoundError(`migration job ${id} not found`);
    return job;
  }
}
