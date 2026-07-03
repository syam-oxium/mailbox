/**
 * SYS-INT-001 — Migration method selection + pilot batch verification before cutover.
 */
import { ValidationError } from '@email-platform/domain-core';

export type SourceSystem = 'exchange' | 'imap' | 'gmail' | 'other';

export type MigrationScope = 'email_only' | 'email_calendar_contacts';

export type JobState = 'planned' | 'pilot' | 'pilot_verified' | 'running' | 'completed' | 'failed';

export interface MigrationJob {
  id: string;
  source: SourceSystem;
  scope: MigrationScope;
  state: JobState;
  totalMailboxes: number;
  migrated: number;
  pilotMailboxes: string[];
  verifiedPilot: boolean;
  cutoverAllowed: boolean;
}

/** IMAP migrations move email only (Doc-1 §CAP-INT caveat). */
export function defaultScope(source: SourceSystem): MigrationScope {
  return source === 'exchange' ? 'email_calendar_contacts' : 'email_only';
}

export function startPilot(job: MigrationJob, pilotMailboxes: string[]): MigrationJob {
  if (pilotMailboxes.length === 0) throw new ValidationError('pilot needs at least one mailbox');
  return { ...job, state: 'pilot', pilotMailboxes };
}

export interface PilotVerification {
  expectedMessages: number;
  importedMessages: number;
  checksumMatches: boolean;
}

/** A pilot is verified only when counts match and checksums agree (no silent loss). */
export function verifyPilot(job: MigrationJob, result: PilotVerification): MigrationJob {
  if (job.state !== 'pilot') throw new ValidationError('job is not in pilot state');
  const ok =
    result.checksumMatches &&
    result.expectedMessages > 0 &&
    result.importedMessages === result.expectedMessages;
  return {
    ...job,
    state: ok ? 'pilot_verified' : 'failed',
    verifiedPilot: ok,
    cutoverAllowed: ok,
  };
}

/** Cutover is blocked until a pilot batch is verified (SYS-INT-001). */
export function canCutover(job: MigrationJob): boolean {
  return job.cutoverAllowed && job.verifiedPilot;
}
