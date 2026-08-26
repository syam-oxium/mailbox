import type { DocumentRecord } from '../../domain/document';
import type { SignatureRequest, Signer } from '../../domain/signature';
import type { AuditEvent } from '../../domain/audit';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

/** Mints unguessable signer capability tokens (≥ 32 bytes of entropy, URL-safe). */
export interface TokenMinter {
  mint(): string;
}

export interface DocumentRepo {
  save(doc: DocumentRecord): Promise<void>;
  get(id: string): Promise<DocumentRecord | null>;
  /** Documents `email` owns or that are shared with them. */
  listFor(email: string): Promise<DocumentRecord[]>;
  delete(id: string): Promise<void>;
}

export interface SignatureRequestRepo {
  save(request: SignatureRequest): Promise<void>;
  get(id: string): Promise<SignatureRequest | null>;
  /** Token lookup for the public /sign surface. */
  getByToken(token: string): Promise<{ request: SignatureRequest; signer: Signer } | null>;
  listByDocument(documentId: string): Promise<SignatureRequest[]>;
  /** Every still-pending envelope (the reminder pass's work list). */
  listOpen(): Promise<SignatureRequest[]>;
}

export interface AuditLog {
  append(event: AuditEvent): Promise<void>;
  listByDocument(documentId: string): Promise<AuditEvent[]>;
}

export interface StoredBlob {
  bytes: Uint8Array;
  contentType: string;
  filename: string;
}

export interface DocumentBlobStore {
  put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }>;
  get(id: string): Promise<StoredBlob | null>;
  delete(id: string): Promise<void>;
}

/** Outbound email. `from` is a platform mailbox (the request/approval creator). */
export interface Notifier {
  send(mail: { from: string; to: string[]; subject: string; html: string }): Promise<void>;
}

export interface CertificateSigner {
  name: string;
  email: string;
  signedAt: string;
  typedName: string;
  ip?: string;
  /** PNG data URL of the drawn signature, if any. */
  signatureImage?: string;
  /** Field responses this signer submitted, in spec order. */
  responses?: Array<{ label: string; value: string }>;
}

export interface CertificateData {
  documentTitle: string;
  /** SHA-256 (hex) of the source PDF the parties signed. */
  documentSha256: string;
  requestId: string;
  completedAt: string;
  signers: CertificateSigner[];
}

/** Appends a human-readable signature-certificate page to a PDF. */
export interface PdfStamper {
  appendCertificate(pdf: Uint8Array, certificate: CertificateData): Promise<Uint8Array>;
  /**
   * Throws (ValidationError) unless the bytes are a PDF this stamper can actually process.
   * Called BEFORE an envelope is created: a file that only fails at finalize — after every signer
   * has signed — would otherwise have no recovery path.
   */
  assertReadable(pdf: Uint8Array): Promise<void>;
}

export interface Seal {
  algorithm: string;
  signature: string;
  publicKeyPem: string;
}

/** Platform tamper-evidence: signs the final PDF's SHA-256 with the platform key. */
export interface Sealer {
  seal(sha256Hex: string): Promise<Seal>;
}
