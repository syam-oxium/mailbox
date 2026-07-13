/**
 * SYS-DAU-006 — e-Stamp snapshot carried by an authored document. This is a DENORMALIZED copy of
 * the e-stamping service's record (services never import each other; the composing app copies the
 * snapshot — docs/adr/e-stamping-plan.md). When present, the rendered PDF opens with the e-stamp
 * certificate page and, if the user uploaded their own e-stamp certificate PDF, its pages are
 * prepended by the app-layer bridge at send time.
 */

import { ValidationError } from '@email-platform/domain-core/errors';

export interface DocumentStampInfo {
  /** Id of the StampRecord in the e-stamping service (for blob lookup at send time). */
  stampId: string;
  certificateNumber: string;
  documentType: string;
  /** Duty paid, in INR. */
  stampValue: number;
  currency: string;
  payableState: string;
  issuedBy: string;
  issuedAt: string;
  validUntil: string;
  parties: string[];
  status: 'pending' | 'acquired' | 'failed';
  /** True when the user uploaded their own e-stamp certificate PDF. */
  hasUploadedDoc: boolean;
  /** True when the stamp came from the simulated (non-legal) issuer. */
  simulated: boolean;
}

const STAMP_STATUSES = ['pending', 'acquired', 'failed'] as const;

/**
 * Defense-in-depth shape check for a stamp snapshot before it is persisted. The composing app is
 * the only legitimate writer, but TypeScript types don't exist at runtime — a malformed snapshot
 * (e.g. a non-numeric stampValue) would otherwise crash rendering later.
 */
export function assertStampInfo(value: DocumentStampInfo): DocumentStampInfo {
  const strings: (keyof DocumentStampInfo)[] = [
    'stampId',
    'certificateNumber',
    'documentType',
    'currency',
    'payableState',
    'issuedBy',
    'issuedAt',
    'validUntil',
  ];
  for (const key of strings) {
    if (typeof value[key] !== 'string' || (value[key] as string).length === 0) {
      throw new ValidationError(`invalid stamp snapshot: ${key} must be a non-empty string`);
    }
  }
  if (!Number.isFinite(value.stampValue) || value.stampValue <= 0) {
    throw new ValidationError('invalid stamp snapshot: stampValue must be a positive number');
  }
  if (!Array.isArray(value.parties) || value.parties.some((p) => typeof p !== 'string')) {
    throw new ValidationError('invalid stamp snapshot: parties must be strings');
  }
  if (!STAMP_STATUSES.includes(value.status)) {
    throw new ValidationError('invalid stamp snapshot: unknown status');
  }
  if (typeof value.hasUploadedDoc !== 'boolean' || typeof value.simulated !== 'boolean') {
    throw new ValidationError('invalid stamp snapshot: flags must be booleans');
  }
  return value;
}
