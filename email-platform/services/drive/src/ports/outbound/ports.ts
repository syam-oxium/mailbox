import type { DriveNode } from '../../domain/node';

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
