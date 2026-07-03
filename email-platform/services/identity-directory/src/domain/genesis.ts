import { ConflictError } from '@email-platform/domain-core';
import { requiresPhishingResistant2sv } from './user';

/**
 * Genesis bootstrap invariants (Doc-1 §2.3, RISK-32; Doc-2 UI-ADM-005). On a fresh install there
 * is NO pre-existing super-admin. The first account to complete secured setup becomes the root of
 * trust. The flow must not be re-triggerable once a super-admin exists.
 */
export interface GenesisRequest {
  email: string;
  displayName: string;
  phishingResistant2sv: boolean;
  recoveryContact: string;
}

export class GenesisAlreadyCompletedError extends ConflictError {
  constructor() {
    super('A super-admin already exists; genesis bootstrap is permanently disabled.');
  }
}

export class WeakGenesisFactorError extends ConflictError {
  constructor() {
    super('The genesis super-admin must enrol a phishing-resistant 2SV factor before activation.');
  }
}

export function assertCanBootstrap(superAdminCount: number, req: GenesisRequest): void {
  if (superAdminCount > 0) throw new GenesisAlreadyCompletedError();
  if (!req.phishingResistant2sv || !requiresPhishingResistant2sv(['super_admin'])) {
    throw new WeakGenesisFactorError();
  }
  if (!req.recoveryContact || req.recoveryContact.trim() === '') {
    throw new ConflictError('A recovery/break-glass contact is required for genesis.');
  }
}
