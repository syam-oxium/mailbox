import type { DriveNode } from '../../domain/node';
import type { ShareLink } from '../../domain/share';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export interface DriveRepo {
  save(node: DriveNode): Promise<void>;
  get(id: string): Promise<DriveNode | null>;
  /** Every node owned by one user (live and trashed). */
  listByOwner(ownerEmail: string): Promise<DriveNode[]>;
  /** Every node across the deployment (live and trashed) — quota accounting reads this. */
  all(): Promise<DriveNode[]>;
  delete(id: string): Promise<void>;
}

export interface StoredDriveBlob {
  bytes: Uint8Array;
  contentType: string;
  filename: string;
}

/** File bytes, keyed by server-minted opaque ids (`driveblob_…`). */
export interface DriveBlobStore {
  put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }>;
  get(id: string): Promise<StoredDriveBlob | null>;
  delete(id: string): Promise<void>;
}

/** Admin-pinned per-org quotas (bytes). Orgs without an entry share the pool equally. */
export interface QuotaOverrideStore {
  all(): Promise<Record<string, number>>;
  /** `null` clears the override (back to the equal split). */
  set(orgId: string, quotaBytes: number | null): Promise<void>;
}

/** Share links, keyed by id; `findByToken` is the public lookup every visitor request makes. */
export interface DriveShareStore {
  save(link: ShareLink): Promise<void>;
  get(id: string): Promise<ShareLink | null>;
  findByToken(token: string): Promise<ShareLink | null>;
  /** Every link the owner has minted, across all of their nodes (live, revoked and expired). */
  listByOwner(ownerEmail: string): Promise<ShareLink[]>;
  delete(id: string): Promise<void>;
}

/**
 * The secrets behind a share link: its URL token, the unlock grant handed to a visitor who passes
 * the password check, and password hashing/verification. A port because minting and hashing are
 * node:crypto work — the application layer stays free of builtins, and tests stay deterministic.
 */
export interface ShareSecrets {
  /** A fresh, unguessable URL token. */
  mintToken(): string;
  /** A fresh unlock grant (the cookie value for a password-protected link). */
  mintGrant(): string;
  hashPassword(password: string): Promise<string>;
  verifyPassword(password: string, stored: string): Promise<boolean>;
  /** Constant-time comparison for replayed grants. */
  secretsMatch(a: string, b: string): boolean;
}

/** Free space on the volume backing the drive store; `null` when it cannot be determined. */
export interface DiskMonitor {
  freeBytes(): Promise<number | null>;
}

export interface OrgSummary {
  id: string;
  name: string;
}

/**
 * Anti-corruption port into the identity directory (services never import each other — the app
 * layer adapts identity-directory onto this): which organisation an email belongs to, and the
 * organisations the pool is divided between.
 */
export interface OrgDirectory {
  orgIdForEmail(email: string): Promise<string>;
  listOrgs(): Promise<OrgSummary[]>;
}
