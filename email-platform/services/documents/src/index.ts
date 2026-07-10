export * from './domain/document';
export * from './domain/approval';
export * from './domain/signature';
export * from './domain/audit';
export * from './application/documents-service';
export type {
  AuditLog,
  CertificateData,
  CertificateSigner,
  Clock,
  DocumentBlobStore,
  DocumentRepo,
  IdGenerator,
  Notifier,
  PdfStamper,
  Seal,
  Sealer,
  SignatureRequestRepo,
  StoredBlob,
  TokenMinter,
} from './ports/outbound/repositories';
export {
  CapturingNotifier,
  InMemoryAuditLog,
  InMemoryDocumentBlobStore,
  InMemoryDocumentRepo,
  InMemorySignatureRequestRepo,
  PassthroughStamper,
  RandomIds,
  RandomTokens,
  SequentialIds,
  SystemClock,
} from './adapters/outbound/in-memory';
export {
  FileAuditLog,
  FileDocumentRepo,
  FileSignatureRequestRepo,
} from './adapters/outbound/file-store';
export { FileDocumentBlobStore } from './adapters/outbound/file-blob-store';
export { PdfLibStamper } from './adapters/outbound/pdf-stamper';
export {
  FileRsaSealer,
  InMemorySealer,
  sha256Hex,
  verifySeal,
} from './adapters/outbound/rsa-sealer';

import { DocumentsService, type DocumentsDeps } from './application/documents-service';
import {
  CapturingNotifier,
  InMemoryAuditLog,
  InMemoryDocumentBlobStore,
  InMemoryDocumentRepo,
  InMemorySignatureRequestRepo,
  PassthroughStamper,
  RandomIds,
  RandomTokens,
  SystemClock,
} from './adapters/outbound/in-memory';
import { InMemorySealer } from './adapters/outbound/rsa-sealer';

/** In-memory defaults for tests/demo; production overrides repos, blobs, notifier, stamper, sealer. */
export function createDocuments(overrides: Partial<DocumentsDeps> = {}): {
  service: DocumentsService;
  deps: DocumentsDeps;
} {
  const deps: DocumentsDeps = {
    repo: overrides.repo ?? new InMemoryDocumentRepo(),
    requests: overrides.requests ?? new InMemorySignatureRequestRepo(),
    audit: overrides.audit ?? new InMemoryAuditLog(),
    blobs: overrides.blobs ?? new InMemoryDocumentBlobStore(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
    tokens: overrides.tokens ?? new RandomTokens(),
    notifier: overrides.notifier ?? new CapturingNotifier(),
    stamper: overrides.stamper ?? new PassthroughStamper(),
    sealer: overrides.sealer ?? new InMemorySealer(),
  };
  return { service: new DocumentsService(deps), deps };
}
