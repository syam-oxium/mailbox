import type {
  StampCertificate,
  StampDocumentType,
  StampReceipt,
  StampRecord,
  StampStatus,
} from '../../domain/stamp';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export interface StampRepo {
  save(stamp: StampRecord): Promise<void>;
  get(id: string): Promise<StampRecord | null>;
  listByOwner(ownerId: string): Promise<StampRecord[]>;
}

export interface StoredStampBlob {
  bytes: Uint8Array;
  contentType: string;
  filename: string;
}

/** Bytes of user-uploaded e-stamp certificate PDFs (and, later, provider receipts). */
export interface StampBlobStore {
  put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }>;
  get(id: string): Promise<StoredStampBlob | null>;
  delete(id: string): Promise<void>;
}

export interface GatewayAcquireRequest {
  documentType: StampDocumentType;
  stampValue: number;
  payableState: string;
  payeeReference: string;
  parties: string[];
  subject?: string;
}

export interface GatewayAcquireResult {
  gatewayStampId: string;
  status: StampStatus;
  paymentUrl?: string;
  /** Simulated gateways issue immediately; real ones settle via getStatus polling. */
  certificate?: StampCertificate;
  receipt?: StampReceipt;
}

export interface GatewayStatusResult {
  status: StampStatus;
  certificate?: StampCertificate;
  receipt?: StampReceipt;
  failureReason?: string;
}

/**
 * The e-stamp provider (reference architecture §3): OAuth client-credentials REST gateway, or the
 * simulated issuer when no provider is configured. Implemented only in adapters.
 */
export interface EStampGateway {
  /** Whether this gateway issues real, legally valid stamps. */
  readonly simulated: boolean;
  acquire(request: GatewayAcquireRequest): Promise<GatewayAcquireResult>;
  getStatus(gatewayStampId: string): Promise<GatewayStatusResult>;
}
