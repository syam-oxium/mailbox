import { DomainError, ValidationError } from '@email-platform/domain-core/errors';

/**
 * Link sharing (SYS-DRV-002): a capability link that lets anyone holding its URL reach ONE node —
 * a file, or a folder and everything live beneath it — without an account. The token in the URL is
 * the whole credential, so it is minted server-side from 24 random bytes and never derived from
 * anything guessable (ids, names, emails).
 *
 * A link can additionally be locked with a password; passing it mints a `grant` that the visitor's
 * browser holds in an httpOnly cookie, so the password itself is never replayed on later requests
 * (and never lands in a URL). Changing or clearing the password rotates the grant, which logs out
 * every outstanding visitor.
 *
 * `access` is the ceiling on what the link can do: `view` lists names, sizes and types only;
 * `download` additionally serves the bytes. Links never grant writes — sharing is read-only.
 *
 * Kept pure: no IO, no node builtins (the webmail client imports this module's labels).
 */

export const SHARE_ACCESS_VALUES = ['view', 'download'] as const;
export type ShareAccess = (typeof SHARE_ACCESS_VALUES)[number];

export interface ShareLink {
  id: string;
  /** The shared node: a file, or the root folder of the shared subtree. */
  nodeId: string;
  /** Lower-cased owner — always the owner of `nodeId`; only they can manage the link. */
  ownerEmail: string;
  /** Opaque URL capability (`shr_…`). Never reused across links. */
  token: string;
  access: ShareAccess;
  /** Encoded password hash, or null when the link is open to anyone with the URL. */
  passwordHash: string | null;
  /**
   * Secret handed to a visitor who passes the password check and replayed by their cookie.
   * Rotated on every password change, which revokes outstanding unlocks. Null when no password.
   */
  unlockSecret: string | null;
  /** ISO instant after which the link stops working, or null to never expire. */
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Set when the owner revokes the link; revoked links are kept until the node is deleted. */
  revokedAt: string | null;
  /** How many times the link has been opened or downloaded (owner-visible activity). */
  accessCount: number;
  lastAccessedAt: string | null;
}

export const SHARE_PASSWORD_REQUIRED_CODE = 'DRIVE_SHARE_PASSWORD_REQUIRED';

/** The link exists but is locked — the visitor must supply its password. */
export class SharePasswordRequiredError extends DomainError {
  constructor(message = 'This link is password protected.') {
    super(SHARE_PASSWORD_REQUIRED_CODE, message);
  }
}

/**
 * Is this the "needs a password" error? Compares the stable CODE, not the class: Next can load
 * this module twice (once through the package barrel the service uses, once through the subpath
 * a page imports), and two copies of the class make `instanceof` quietly false — which would turn
 * every locked link into a 404 instead of a password prompt.
 */
export function isSharePasswordRequired(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === SHARE_PASSWORD_REQUIRED_CODE
  );
}

/** The supplied link password did not match. Deliberately indistinguishable from "no password". */
export class SharePasswordIncorrectError extends DomainError {
  constructor(message = 'That password is not correct.') {
    super('DRIVE_SHARE_PASSWORD_INCORRECT', message);
  }
}

/** The link forbids downloading (view-only). */
export class ShareDownloadNotAllowedError extends DomainError {
  constructor(message = 'This link does not allow downloads.') {
    super('DRIVE_SHARE_DOWNLOAD_DENIED', message);
  }
}

export const MIN_SHARE_PASSWORD_LENGTH = 6;
export const MAX_SHARE_PASSWORD_LENGTH = 128;

export function normalizeShareAccess(value: unknown): ShareAccess {
  if (value === 'view' || value === 'download') return value;
  throw new ValidationError('Choose either view-only or download access.');
}

/** Link passwords are secrets a human types — length is the only rule worth enforcing here. */
export function normalizeSharePassword(password: string): string {
  if (password.length < MIN_SHARE_PASSWORD_LENGTH) {
    throw new ValidationError(
      `The link password must be at least ${MIN_SHARE_PASSWORD_LENGTH} characters.`,
    );
  }
  if (password.length > MAX_SHARE_PASSWORD_LENGTH) {
    throw new ValidationError('That password is too long.');
  }
  return password;
}

/**
 * Validate a requested expiry: a real instant, strictly in the future. Null means "never expires".
 */
export function normalizeShareExpiry(expiresAt: string | null, nowIso: string): string | null {
  if (expiresAt === null) return null;
  const when = new Date(expiresAt);
  if (Number.isNaN(when.getTime())) throw new ValidationError('That expiry date is not valid.');
  const iso = when.toISOString();
  if (iso <= nowIso) throw new ValidationError('The expiry date must be in the future.');
  return iso;
}

export function isShareExpired(link: ShareLink, nowIso: string): boolean {
  return link.expiresAt !== null && link.expiresAt <= nowIso;
}

/** A link only works while it is neither revoked nor past its expiry. */
export function isShareActive(link: ShareLink, nowIso: string): boolean {
  return link.revokedAt === null && !isShareExpired(link, nowIso);
}

/** Why a link is not usable, for the owner's management list. */
export type ShareStatus = 'active' | 'revoked' | 'expired';

export function shareStatus(link: ShareLink, nowIso: string): ShareStatus {
  if (link.revokedAt !== null) return 'revoked';
  if (isShareExpired(link, nowIso)) return 'expired';
  return 'active';
}
