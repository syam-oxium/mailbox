import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { tokenEquals } from './token-compare';
import type { DocumentRecord } from '../../domain/document';
import type { SignatureRequest, Signer } from '../../domain/signature';
import type { AuditEvent } from '../../domain/audit';
import type {
  AuditLog,
  Clock,
  DocumentBlobStore,
  DocumentRepo,
  IdGenerator,
  Notifier,
  PdfStamper,
  SignatureRequestRepo,
  StoredBlob,
  TokenMinter,
} from '../../ports/outbound/repositories';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/**
 * Collision-resistant id generator for PRODUCTION (mirrors the mailbox's RandomIds). A sequential
 * counter resets on restart and collides with persisted ids — never use one for a durable store.
 */
export class RandomIds implements IdGenerator {
  next(prefix: string): string {
    return `${prefix}-${randomUUID()}`;
  }
}

/** Deterministic ids for tests. */
export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

/** 32 bytes of entropy, URL-safe — the signer capability token. */
export class RandomTokens implements TokenMinter {
  mint(): string {
    return randomBytes(32).toString('base64url');
  }
}

export class InMemoryDocumentRepo implements DocumentRepo {
  private docs = new Map<string, DocumentRecord>();

  async save(doc: DocumentRecord): Promise<void> {
    this.docs.set(doc.id, doc);
  }
  async get(id: string): Promise<DocumentRecord | null> {
    return this.docs.get(id) ?? null;
  }
  async listFor(email: string): Promise<DocumentRecord[]> {
    return [...this.docs.values()].filter(
      (d) => d.ownerId === email || d.shares.some((s) => s.email === email),
    );
  }
  async delete(id: string): Promise<void> {
    this.docs.delete(id);
  }
}

export class InMemorySignatureRequestRepo implements SignatureRequestRepo {
  private requests = new Map<string, SignatureRequest>();

  async save(request: SignatureRequest): Promise<void> {
    this.requests.set(request.id, request);
  }
  async get(id: string): Promise<SignatureRequest | null> {
    return this.requests.get(id) ?? null;
  }
  async getByToken(token: string): Promise<{ request: SignatureRequest; signer: Signer } | null> {
    for (const request of this.requests.values()) {
      const signer = request.signers.find((s) => tokenEquals(s.token, token));
      if (signer) return { request, signer };
    }
    return null;
  }
  async listByDocument(documentId: string): Promise<SignatureRequest[]> {
    return [...this.requests.values()].filter((r) => r.documentId === documentId);
  }
  async listOpen(): Promise<SignatureRequest[]> {
    return [...this.requests.values()].filter((r) => r.status === 'pending');
  }
}

export class InMemoryAuditLog implements AuditLog {
  private events: AuditEvent[] = [];

  async append(event: AuditEvent): Promise<void> {
    this.events = [...this.events, event];
  }
  async listByDocument(documentId: string): Promise<AuditEvent[]> {
    return this.events.filter((e) => e.documentId === documentId);
  }
}

export class InMemoryDocumentBlobStore implements DocumentBlobStore {
  private blobs = new Map<string, StoredBlob>();

  async put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }> {
    const id = `docblob_${randomBytes(16).toString('base64url')}`;
    this.blobs.set(id, { bytes, contentType: meta.contentType, filename: meta.filename });
    return { id, size: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  async get(id: string): Promise<StoredBlob | null> {
    return this.blobs.get(id) ?? null;
  }
  async delete(id: string): Promise<void> {
    this.blobs.delete(id);
  }
}

export interface SentMail {
  from: string;
  to: string[];
  subject: string;
  html: string;
}

/** Records outbound mail (tests + demo mode where there is no real relay). */
export class CapturingNotifier implements Notifier {
  readonly sent: SentMail[] = [];
  async send(mail: SentMail): Promise<void> {
    this.sent.push(mail);
  }
}

/** Test stamper: returns the input bytes unchanged (the real one appends a certificate page). */
export class PassthroughStamper implements PdfStamper {
  async appendCertificate(pdf: Uint8Array): Promise<Uint8Array> {
    return pdf;
  }
  async assertReadable(): Promise<void> {
    // Accepts anything — tests exercise the flow, not pdf-lib parsing.
  }
}
