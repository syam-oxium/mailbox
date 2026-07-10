/**
 * SYS-DOC-003 — E-signature envelope. Signers sign in sequence; each holds an opaque random token
 * that is the ONLY handle the public /sign surface accepts. Completion is recorded by the
 * application layer (certificate page + platform seal). Pure transitions only.
 */

import { ConflictError, ValidationError } from '@email-platform/domain-core';
import { normalizeEmail } from './email';

export type SignerStatus = 'waiting' | 'pending' | 'signed' | 'declined';

export interface Signer {
  email: string;
  name?: string;
  /** 1-based signing order. */
  order: number;
  /** Opaque random capability token for the public sign page (never reused across signers). */
  token: string;
  status: SignerStatus;
  viewedAt?: string;
  signedAt?: string;
  /** The name the signer typed as consent (always present once signed). */
  typedName?: string;
  /** Drawn signature as a bounded PNG data URL, if the signer drew one. */
  signatureImage?: string;
  ip?: string;
  userAgent?: string;
  declinedAt?: string;
  declineReason?: string;
}

export type SignatureRequestStatus = 'pending' | 'completed' | 'declined' | 'cancelled';

export interface SealInfo {
  algorithm: string;
  /** Base64 signature over the final PDF's SHA-256 hex. */
  signature: string;
  publicKeyPem: string;
}

export interface CompletionInfo {
  blobId: string;
  sha256: string;
  sealedAt: string;
  seal: SealInfo;
}

export interface SignatureRequest {
  id: string;
  documentId: string;
  /** Document version the envelope was sent for. */
  version: number;
  /** Denormalized for the public sign page (no document access by token). */
  title: string;
  createdBy: string;
  createdAt: string;
  message?: string;
  /** External origin captured at creation so completion emails work without a request context. */
  linkBase: string;
  status: SignatureRequestStatus;
  signers: Signer[];
  completed?: CompletionInfo;
  cancelledAt?: string;
  /**
   * Set when every signer has signed but stamping/sealing failed — the envelope stays `pending`
   * (signatures are never lost) until the owner retries finalization.
   */
  finalizeError?: string;
}

/** Envelope ceiling — also keeps the sealed PDF (one certificate block per signer, each with up to
 * a 200 KB drawn image) comfortably inside the serving size cap. */
export const MAX_SIGNERS = 10;

export function createSigners(
  entries: Array<{ email: string; name?: string }>,
  mintToken: () => string,
): Signer[] {
  const cleaned = entries
    .map((e) => ({ email: normalizeEmail(e.email), name: e.name?.trim() || undefined }))
    .filter((e) => e.email.length > 0);
  if (cleaned.length === 0)
    throw new ValidationError('a signature request needs at least one signer');
  if (cleaned.length > MAX_SIGNERS) {
    throw new ValidationError(`a signature request supports at most ${MAX_SIGNERS} signers`);
  }
  if (new Set(cleaned.map((e) => e.email)).size !== cleaned.length) {
    throw new ValidationError('each signer can appear only once');
  }
  return cleaned.map((e, i) => ({
    ...e,
    order: i + 1,
    token: mintToken(),
    status: i === 0 ? ('pending' as const) : ('waiting' as const),
  }));
}

/** The signer whose turn it is, or null when the envelope is settled. */
export function activeSigner(request: SignatureRequest): Signer | null {
  if (request.status !== 'pending') return null;
  return request.signers.find((s) => s.status === 'pending') ?? null;
}

export function signerByToken(request: SignatureRequest, token: string): Signer | null {
  return request.signers.find((s) => s.token === token) ?? null;
}

function assertActionable(request: SignatureRequest, token: string): Signer {
  if (request.status === 'cancelled')
    throw new ConflictError('this signature request was cancelled');
  if (request.status === 'declined') throw new ConflictError('this signature request was declined');
  if (request.status === 'completed')
    throw new ConflictError('this document is already fully signed');
  const signer = signerByToken(request, token);
  if (!signer) throw new ValidationError('unknown signer token');
  if (signer.status === 'signed') throw new ConflictError('you have already signed this document');
  if (signer.status === 'declined') throw new ConflictError('you have already declined to sign');
  if (signer.status === 'waiting') {
    throw new ConflictError('it is not your turn to sign yet — you will be emailed when it is');
  }
  return signer;
}

export interface SignatureData {
  typedName: string;
  signatureImage?: string;
  ip?: string;
  userAgent?: string;
}

/** Immutable — records the active signer's signature and advances the next signer to `pending`. */
export function applySignature(
  request: SignatureRequest,
  token: string,
  data: SignatureData,
  at: string,
): SignatureRequest {
  const signer = assertActionable(request, token);
  const typedName = data.typedName.trim();
  if (!typedName) throw new ValidationError('type your full name to sign');
  const signers = request.signers.map((s) => {
    if (s.token === token) {
      return {
        ...s,
        status: 'signed' as const,
        signedAt: at,
        typedName,
        signatureImage: data.signatureImage,
        ip: data.ip,
        userAgent: data.userAgent,
      };
    }
    if (s.status === 'waiting' && s.order === signer.order + 1) {
      return { ...s, status: 'pending' as const };
    }
    return s;
  });
  return { ...request, signers };
}

export function allSigned(request: SignatureRequest): boolean {
  return request.signers.every((s) => s.status === 'signed');
}

/** Immutable — the active signer declines; the whole envelope settles as declined. */
export function applyDecline(
  request: SignatureRequest,
  token: string,
  reason: string | undefined,
  at: string,
): SignatureRequest {
  assertActionable(request, token);
  const signers = request.signers.map((s) =>
    s.token === token
      ? {
          ...s,
          status: 'declined' as const,
          declinedAt: at,
          declineReason: reason?.trim() || undefined,
        }
      : s,
  );
  return { ...request, signers, status: 'declined' };
}
