/**
 * SYS-EST-001 — e-Stamp record. One record per acquired (or uploaded) Indian e-stamp: who owns
 * it, what instrument it stamps, the duty paid, and the certificate the provider issued. Pure
 * entity + transitions; the gateway I/O lives behind ports (docs/adr/e-stamping-plan.md).
 */

import { ValidationError } from '@email-platform/domain-core/errors';

export type StampDocumentType =
  'CONTRACT' | 'AGREEMENT' | 'DEED' | 'AFFIDAVIT' | 'MOU' | 'INVOICE' | 'RECEIPT' | 'OTHER';

export const STAMP_DOCUMENT_TYPES: readonly StampDocumentType[] = [
  'CONTRACT',
  'AGREEMENT',
  'DEED',
  'AFFIDAVIT',
  'MOU',
  'INVOICE',
  'RECEIPT',
  'OTHER',
];

export type StampStatus = 'pending' | 'acquired' | 'failed';

/** How the stamp entered the system. */
export type StampProvider = 'gateway' | 'uploaded' | 'simulated';

/** The certificate the e-stamp provider issues once duty is paid. */
export interface StampCertificate {
  certificateNumber: string;
  issuedBy: string;
  issuedAt: string;
  validUntil: string;
  certificatePem?: string;
}

export interface StampReceipt {
  receiptId: string;
  receiptHash?: string;
  /** Provider-hosted receipt PDF, when the gateway supplies one. */
  receiptUrl?: string;
}

export interface StampRecord {
  id: string;
  /** Owner's normalized email. */
  ownerId: string;
  documentType: StampDocumentType;
  /** Duty paid, in INR. */
  stampValue: number;
  currency: 'INR';
  /** State code the duty is payable to (e.g. KL, MH, DL). */
  payableState: string;
  parties: string[];
  subject?: string;
  status: StampStatus;
  provider: StampProvider;
  certificate?: StampCertificate;
  receipt?: StampReceipt;
  /** Blob id of the user-uploaded e-stamp certificate PDF (provider = 'uploaded'). */
  uploadedDocBlobId?: string;
  /** Provider-side identifiers while a gateway acquisition is in flight. */
  gatewayStampId?: string;
  paymentUrl?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

const STATE_CODE = /^[A-Z]{2}$/;

export function assertPayableState(state: string): string {
  const clean = state.trim().toUpperCase();
  if (!STATE_CODE.test(clean)) {
    throw new ValidationError('payable state must be a two-letter state code (e.g. KL)');
  }
  return clean;
}

export function assertStampValue(value: number): number {
  if (!Number.isFinite(value)) {
    throw new ValidationError('the stamp value must be a positive amount');
  }
  // Round FIRST: a value in (0, 0.005) would otherwise pass the positivity check and persist as 0.
  const rounded = Math.round(value * 100) / 100;
  if (rounded <= 0) {
    throw new ValidationError('the stamp value must be a positive amount');
  }
  if (rounded > 10_000_000) {
    throw new ValidationError('the stamp value is implausibly large');
  }
  return rounded;
}

export function assertDocumentType(value: string): StampDocumentType {
  const clean = value.trim().toUpperCase() as StampDocumentType;
  if (!STAMP_DOCUMENT_TYPES.includes(clean)) {
    throw new ValidationError(`unknown document type: ${value}`);
  }
  return clean;
}

export function cleanParties(parties: string[]): string[] {
  const cleaned = parties.map((p) => p.trim()).filter(Boolean);
  if (cleaned.length > 10) throw new ValidationError('at most 10 parties are supported');
  return cleaned;
}

/** Immutable — settle a pending gateway acquisition with its certificate. */
export function markAcquired(
  stamp: StampRecord,
  certificate: StampCertificate,
  receipt: StampReceipt | undefined,
  at: string,
): StampRecord {
  if (stamp.status === 'acquired') return stamp;
  return { ...stamp, status: 'acquired', certificate, receipt, updatedAt: at };
}

/** Immutable — record a failed acquisition. */
export function markFailed(stamp: StampRecord, reason: string, at: string): StampRecord {
  if (stamp.status === 'acquired') return stamp; // an issued stamp never regresses
  return { ...stamp, status: 'failed', failureReason: reason, updatedAt: at };
}
