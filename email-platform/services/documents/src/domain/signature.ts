/**
 * SYS-DOC-003 — E-signature envelope. Signers sign in sequence; each holds an opaque random token
 * that is the ONLY handle the public /sign surface accepts. Completion is recorded by the
 * application layer (certificate page + platform seal). Pure transitions only.
 */

import { ConflictError, ValidationError } from '@email-platform/domain-core';
import { normalizeEmail } from './email';

export type SignerStatus = 'waiting' | 'pending' | 'signed' | 'declined';

/**
 * A data field this signer is asked to complete on the sign page (denormalized from the
 * authoring layer at envelope creation — the envelope never reads the authored document).
 * Signature/initials are NOT specs: the signing ceremony itself fulfils those.
 */
export type SignerFieldType = 'text' | 'date' | 'checkbox' | 'dropdown' | 'radio';

export interface SignerFieldSpec {
  id: string;
  label: string;
  type: SignerFieldType;
  required: boolean;
  /** Choice values for dropdown/radio. */
  options?: string[];
}

export interface Signer {
  email: string;
  name?: string;
  /** 1-based signing order. */
  order: number;
  /** Opaque random capability token for the public sign page (never reused across signers). */
  token: string;
  status: SignerStatus;
  /** Fields this signer must/may complete before signing. */
  fields?: SignerFieldSpec[];
  /** The values they submitted, keyed by field id (recorded with the signature). */
  fieldValues?: Record<string, string>;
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

/** Automatic nudges to the active signer, day-granular (charted: "until completed or expired"). */
export interface ReminderSettings {
  /** Days after the envelope was created (or the last reminder) before the first nudge. */
  firstAfterDays: number;
  /** Repeat cadence after the first reminder; absent = remind once. */
  repeatEveryDays?: number;
}

export const MAX_EXPIRES_IN_DAYS = 365;
export const MAX_REMINDER_DAYS = 60;

export function assertReminderSettings(
  value: ReminderSettings | undefined,
): ReminderSettings | undefined {
  if (value === undefined) return undefined;
  const { firstAfterDays, repeatEveryDays } = value;
  if (!Number.isInteger(firstAfterDays) || firstAfterDays < 1 || firstAfterDays > MAX_REMINDER_DAYS)
    throw new ValidationError(`the first reminder must be 1..${MAX_REMINDER_DAYS} days out`);
  if (
    repeatEveryDays !== undefined &&
    (!Number.isInteger(repeatEveryDays) ||
      repeatEveryDays < 1 ||
      repeatEveryDays > MAX_REMINDER_DAYS)
  )
    throw new ValidationError(`the repeat cadence must be 1..${MAX_REMINDER_DAYS} days`);
  return repeatEveryDays === undefined ? { firstAfterDays } : { firstAfterDays, repeatEveryDays };
}

export function assertExpiresInDays(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || value < 1 || value > MAX_EXPIRES_IN_DAYS)
    throw new ValidationError(`expiration must be 1..${MAX_EXPIRES_IN_DAYS} days`);
  return value;
}

/** A pending envelope whose offer has lapsed — signing is refused, the record stays intact. */
export function isExpired(
  request: Pick<SignatureRequest, 'status' | 'expiresAt'>,
  nowIso: string,
): boolean {
  return request.status === 'pending' && !!request.expiresAt && nowIso > request.expiresAt;
}

/** Whether the active signer is due a reminder at `nowIso` (idempotent via lastReminderAt). */
export function reminderDue(request: SignatureRequest, nowIso: string): boolean {
  if (request.status !== 'pending' || !request.reminders) return false;
  if (isExpired(request, nowIso)) return false;
  const day = 24 * 60 * 60 * 1000;
  const now = new Date(nowIso).getTime();
  if (!request.lastReminderAt) {
    return now >= new Date(request.createdAt).getTime() + request.reminders.firstAfterDays * day;
  }
  if (request.reminders.repeatEveryDays === undefined) return false;
  return (
    now >= new Date(request.lastReminderAt).getTime() + request.reminders.repeatEveryDays * day
  );
}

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
  /** ISO instant after which a still-pending envelope lapses (signing is refused). */
  expiresAt?: string;
  /** Automatic nudge settings; absent = no reminders. */
  reminders?: ReminderSettings;
  /** When the last reminder went out (the reminder pass's idempotence marker). */
  lastReminderAt?: string;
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
export const MAX_SIGNER_FIELDS = 40;
export const MAX_FIELD_VALUE_LENGTH = 2000;
const SIGNER_FIELD_TYPES: readonly SignerFieldType[] = [
  'text',
  'date',
  'checkbox',
  'dropdown',
  'radio',
];

/** Validate a caller-supplied field-spec list (runtime boundary — types don't exist then). */
function assertFieldSpecs(fields: SignerFieldSpec[] | undefined): SignerFieldSpec[] | undefined {
  if (fields === undefined) return undefined;
  if (!Array.isArray(fields)) throw new ValidationError('signer fields must be a list');
  if (fields.length === 0) return undefined;
  if (fields.length > MAX_SIGNER_FIELDS) {
    throw new ValidationError(`a signer supports at most ${MAX_SIGNER_FIELDS} fields`);
  }
  const seen = new Set<string>();
  for (const field of fields) {
    if (typeof field.id !== 'string' || field.id.length === 0 || field.id.length > 128)
      throw new ValidationError('bad field id');
    if (seen.has(field.id)) throw new ValidationError('field ids must be unique per signer');
    seen.add(field.id);
    if (typeof field.label !== 'string' || field.label.length === 0 || field.label.length > 300)
      throw new ValidationError('bad field label');
    if (!SIGNER_FIELD_TYPES.includes(field.type))
      throw new ValidationError('unknown signer field type');
    if (typeof field.required !== 'boolean')
      throw new ValidationError('field required must be a boolean');
    const isChoice = field.type === 'dropdown' || field.type === 'radio';
    if (field.options !== undefined) {
      if (!isChoice) throw new ValidationError('options are only valid on choice fields');
      if (!Array.isArray(field.options) || field.options.length === 0 || field.options.length > 20)
        throw new ValidationError('choice fields need 1..20 options');
      for (const opt of field.options) {
        if (typeof opt !== 'string' || opt.length === 0 || opt.length > 120)
          throw new ValidationError('bad field option');
      }
    } else if (isChoice) {
      throw new ValidationError('choice fields need at least one option');
    }
  }
  return fields.map((f) => ({
    id: f.id,
    label: f.label,
    type: f.type,
    required: f.required,
    ...(f.options ? { options: [...f.options] } : {}),
  }));
}

export function createSigners(
  entries: Array<{ email: string; name?: string; fields?: SignerFieldSpec[] }>,
  mintToken: () => string,
): Signer[] {
  const cleaned = entries
    .map((e) => ({
      email: normalizeEmail(e.email),
      name: e.name?.trim() || undefined,
      fields: assertFieldSpecs(e.fields),
    }))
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

function assertActionable(request: SignatureRequest, token: string, at: string): Signer {
  if (request.status === 'cancelled')
    throw new ConflictError('this signature request was cancelled');
  if (request.status === 'declined') throw new ConflictError('this signature request was declined');
  if (request.status === 'completed')
    throw new ConflictError('this document is already fully signed');
  if (isExpired(request, at))
    throw new ConflictError('this signature request has expired — ask the sender to resend it');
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
  /** Values for the signer's field specs, keyed by field id. */
  fieldValues?: Record<string, string>;
  ip?: string;
  userAgent?: string;
}

/**
 * Validate submitted values against the signer's field specs: unknown ids are rejected, choice
 * values must be one of the options, checkboxes are 'Yes'/'No', and every required field must be
 * completed ('Yes' for a required checkbox). Returns the cleaned record, or undefined when the
 * signer has no fields.
 */
export function cleanFieldValues(
  specs: SignerFieldSpec[] | undefined,
  submitted: Record<string, string> | undefined,
): Record<string, string> | undefined {
  const fields = specs ?? [];
  const values = submitted ?? {};
  const byId = new Map(fields.map((f) => [f.id, f]));
  const cleaned: Record<string, string> = {};
  for (const [id, raw] of Object.entries(values)) {
    const spec = byId.get(id);
    if (!spec) throw new ValidationError('unknown field in submission');
    if (typeof raw !== 'string') throw new ValidationError('field values must be text');
    const value = raw.trim();
    if (value.length === 0) continue;
    if (value.length > MAX_FIELD_VALUE_LENGTH)
      throw new ValidationError(`the value for "${spec.label}" is too long`);
    if (spec.type === 'checkbox' && value !== 'Yes' && value !== 'No')
      throw new ValidationError(`"${spec.label}" must be Yes or No`);
    if ((spec.type === 'dropdown' || spec.type === 'radio') && !spec.options?.includes(value))
      throw new ValidationError(`"${value}" is not an option for "${spec.label}"`);
    cleaned[id] = value;
  }
  for (const spec of fields) {
    if (!spec.required) continue;
    const value = cleaned[spec.id];
    if (value === undefined || (spec.type === 'checkbox' && value !== 'Yes'))
      throw new ValidationError(`"${spec.label}" is required`);
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

/** Immutable — records the active signer's signature and advances the next signer to `pending`. */
export function applySignature(
  request: SignatureRequest,
  token: string,
  data: SignatureData,
  at: string,
): SignatureRequest {
  const signer = assertActionable(request, token, at);
  const typedName = data.typedName.trim();
  if (!typedName) throw new ValidationError('type your full name to sign');
  const fieldValues = cleanFieldValues(signer.fields, data.fieldValues);
  const signers = request.signers.map((s) => {
    if (s.token === token) {
      return {
        ...s,
        status: 'signed' as const,
        signedAt: at,
        typedName,
        fieldValues,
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
  assertActionable(request, token, at);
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
