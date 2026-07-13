import { NotFoundError, ValidationError } from '@email-platform/domain-core';
import {
  assertDocumentType,
  assertPayableState,
  assertStampValue,
  cleanParties,
  markAcquired,
  markFailed,
  type StampRecord,
} from '../domain/stamp';
import { calculateStampDuty } from '../domain/duty';
import type {
  Clock,
  EStampGateway,
  IdGenerator,
  StampBlobStore,
  StampRepo,
  StoredStampBlob,
} from '../ports/outbound/repositories';

export interface EStampingDeps {
  repo: StampRepo;
  blobs: StampBlobStore;
  gateway: EStampGateway;
  clock: Clock;
  ids: IdGenerator;
}

export interface Actor {
  email: string;
  canManageAll?: boolean;
}

export interface AcquireStampInput {
  documentType: string;
  payableState: string;
  /** Explicit duty; when absent it is calculated from `transactionValue`. */
  stampValue?: number;
  transactionValue?: number;
  parties: string[];
  subject?: string;
}

export interface UploadStampInput {
  documentType: string;
  payableState: string;
  stampValue: number;
  parties: string[];
  certificateNumber: string;
  bytes: Uint8Array;
  contentType: string;
  filename: string;
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isPdfBytes(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((b, i) => bytes[i] === b);
}

export class EStampingService {
  constructor(private readonly deps: EStampingDeps) {}

  /** Whether stamps are issued by a real provider (env-configured) or simulated locally. */
  get simulated(): boolean {
    return this.deps.gateway.simulated;
  }

  /** Suggested duty for the dialog (manual override always allowed). */
  suggestDuty(documentType: string, transactionValue: number, state: string): number {
    return calculateStampDuty(
      assertDocumentType(documentType),
      transactionValue,
      assertPayableState(state),
    );
  }

  /**
   * SYS-EST-003 — acquire an e-stamp through the gateway. With the simulated gateway the stamp is
   * issued immediately; with a real provider the record stays `pending` (with a payment URL) until
   * `refreshStamp` observes the settled status.
   */
  async acquireStamp(actor: Actor, input: AcquireStampInput): Promise<StampRecord> {
    const documentType = assertDocumentType(input.documentType);
    const payableState = assertPayableState(input.payableState);
    const parties = cleanParties(input.parties);
    const stampValue = assertStampValue(
      input.stampValue ??
        (input.transactionValue !== undefined
          ? calculateStampDuty(documentType, input.transactionValue, payableState)
          : NaN),
    );

    const owner = normalizeEmail(actor.email);
    const now = this.deps.clock.now().toISOString();
    const result = await this.deps.gateway.acquire({
      documentType,
      stampValue,
      payableState,
      payeeReference: owner,
      parties,
      subject: input.subject?.trim() || undefined,
    });

    const stamp: StampRecord = {
      id: this.deps.ids.next('stamp'),
      ownerId: owner,
      documentType,
      stampValue,
      currency: 'INR',
      payableState,
      parties,
      subject: input.subject?.trim() || undefined,
      status: result.status,
      provider: this.deps.gateway.simulated ? 'simulated' : 'gateway',
      certificate: result.certificate,
      receipt: result.receipt,
      gatewayStampId: result.gatewayStampId,
      paymentUrl: result.paymentUrl,
      createdAt: now,
      updatedAt: now,
    };
    await this.deps.repo.save(stamp);
    return stamp;
  }

  /** Poll the gateway once for a pending acquisition and persist any settlement. */
  async refreshStamp(actor: Actor, stampId: string): Promise<StampRecord> {
    const stamp = await this.requireOwned(actor, stampId);
    if (stamp.status !== 'pending' || !stamp.gatewayStampId) return stamp;
    const now = this.deps.clock.now().toISOString();
    const status = await this.deps.gateway.getStatus(stamp.gatewayStampId);
    let updated = stamp;
    if (status.status === 'acquired' && status.certificate) {
      updated = markAcquired(stamp, status.certificate, status.receipt, now);
    } else if (status.status === 'failed') {
      updated = markFailed(stamp, status.failureReason ?? 'acquisition failed', now);
    }
    if (updated !== stamp) await this.deps.repo.save(updated);
    return updated;
  }

  /**
   * SYS-EST-004 — register an e-stamp certificate the user already holds (bought from a vendor or
   * a state portal). The uploaded PDF becomes the stamp's artifact and is prepended to the
   * instrument at render time.
   */
  async attachUploadedStamp(actor: Actor, input: UploadStampInput): Promise<StampRecord> {
    const documentType = assertDocumentType(input.documentType);
    const payableState = assertPayableState(input.payableState);
    const stampValue = assertStampValue(input.stampValue);
    const parties = cleanParties(input.parties);
    const certificateNumber = input.certificateNumber.trim();
    if (!certificateNumber) {
      throw new ValidationError('the e-stamp certificate number is required');
    }
    if (input.bytes.byteLength === 0) throw new ValidationError('the uploaded file is empty');
    if (input.bytes.byteLength > MAX_UPLOAD_BYTES) {
      throw new ValidationError('the e-stamp document must be under 10 MB');
    }
    if (!isPdfBytes(input.bytes)) {
      throw new ValidationError('the e-stamp document must be a PDF');
    }

    const owner = normalizeEmail(actor.email);
    const now = this.deps.clock.now().toISOString();
    const stored = await this.deps.blobs.put(input.bytes, {
      contentType: 'application/pdf',
      filename: input.filename.slice(0, 255),
    });
    const stamp: StampRecord = {
      id: this.deps.ids.next('stamp'),
      ownerId: owner,
      documentType,
      stampValue,
      currency: 'INR',
      payableState,
      parties,
      status: 'acquired',
      provider: 'uploaded',
      certificate: {
        certificateNumber,
        issuedBy: `Uploaded e-stamp certificate (${payableState})`,
        issuedAt: now,
        validUntil: now,
      },
      uploadedDocBlobId: stored.id,
      createdAt: now,
      updatedAt: now,
    };
    await this.deps.repo.save(stamp);
    return stamp;
  }

  async getStamp(actor: Actor, stampId: string): Promise<StampRecord> {
    return this.requireOwned(actor, stampId);
  }

  async listStamps(actor: Actor): Promise<StampRecord[]> {
    const all = await this.deps.repo.listByOwner(normalizeEmail(actor.email));
    return [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Bytes of the uploaded e-stamp certificate PDF, for prepending / download. */
  async getUploadedStampDoc(actor: Actor, stampId: string): Promise<StoredStampBlob> {
    const stamp = await this.requireOwned(actor, stampId);
    if (!stamp.uploadedDocBlobId) throw new NotFoundError('this stamp has no uploaded document');
    const blob = await this.deps.blobs.get(stamp.uploadedDocBlobId);
    if (!blob) throw new NotFoundError('stored e-stamp document is missing');
    return blob;
  }

  private async requireOwned(actor: Actor, stampId: string): Promise<StampRecord> {
    const stamp = await this.deps.repo.get(stampId);
    if (!stamp) throw new NotFoundError(`stamp ${stampId} not found`);
    if (actor.canManageAll !== true && stamp.ownerId !== normalizeEmail(actor.email)) {
      throw new NotFoundError(`stamp ${stampId} not found`);
    }
    return stamp;
  }
}
