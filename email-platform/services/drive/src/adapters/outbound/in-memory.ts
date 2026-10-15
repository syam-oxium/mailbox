import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DriveNode } from '../../domain/node';
import type { ShareLink } from '../../domain/share';
import type {
  Clock,
  DiskMonitor,
  DriveBlobStore,
  DriveRepo,
  DriveShareStore,
  IdGenerator,
  OrgDirectory,
  OrgSummary,
  QuotaOverrideStore,
  StoredDriveBlob,
} from '../../ports/outbound/ports';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Collision-resistant ids for production (never SequentialIds for a durable store). */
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

export class InMemoryDriveRepo implements DriveRepo {
  private items = new Map<string, DriveNode>();
  async save(node: DriveNode): Promise<void> {
    this.items.set(node.id, node);
  }
  async get(id: string): Promise<DriveNode | null> {
    return this.items.get(id) ?? null;
  }
  async listByOwner(ownerEmail: string): Promise<DriveNode[]> {
    const lower = ownerEmail.toLowerCase();
    return [...this.items.values()].filter((n) => n.ownerEmail === lower);
  }
  async all(): Promise<DriveNode[]> {
    return [...this.items.values()];
  }
  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }
}

export class InMemoryDriveBlobStore implements DriveBlobStore {
  private blobs = new Map<string, StoredDriveBlob>();
  async put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }> {
    const id = `driveblob_${randomBytes(16).toString('base64url')}`;
    this.blobs.set(id, { bytes, contentType: meta.contentType, filename: meta.filename });
    return { id, size: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  async get(id: string): Promise<StoredDriveBlob | null> {
    return this.blobs.get(id) ?? null;
  }
  async delete(id: string): Promise<void> {
    this.blobs.delete(id);
  }
}

export class InMemoryQuotaOverrideStore implements QuotaOverrideStore {
  private overrides = new Map<string, number>();
  async all(): Promise<Record<string, number>> {
    return Object.fromEntries(this.overrides);
  }
  async set(orgId: string, quotaBytes: number | null): Promise<void> {
    if (quotaBytes === null) this.overrides.delete(orgId);
    else this.overrides.set(orgId, quotaBytes);
  }
}

export class InMemoryDriveShareStore implements DriveShareStore {
  private links = new Map<string, ShareLink>();
  async save(link: ShareLink): Promise<void> {
    this.links.set(link.id, link);
  }
  async get(id: string): Promise<ShareLink | null> {
    return this.links.get(id) ?? null;
  }
  async findByToken(token: string): Promise<ShareLink | null> {
    return [...this.links.values()].find((l) => l.token === token) ?? null;
  }
  async listByOwner(ownerEmail: string): Promise<ShareLink[]> {
    const lower = ownerEmail.toLowerCase();
    return [...this.links.values()].filter((l) => l.ownerEmail === lower);
  }
  async delete(id: string): Promise<void> {
    this.links.delete(id);
  }
}

/** Fixed free-space reading for tests/demo; `null` (default) = unknown, so the guard is skipped. */
export class FixedDiskMonitor implements DiskMonitor {
  constructor(public free: number | null = null) {}
  async freeBytes(): Promise<number | null> {
    return this.free;
  }
}

/**
 * Single-organisation directory for demo/local: every email maps to the default organisation.
 * Production adapts the identity-directory service onto the OrgDirectory port instead.
 */
export class SingleOrgDirectory implements OrgDirectory {
  constructor(
    private readonly orgId = 'org-default',
    private readonly name = 'Organisation',
  ) {}
  async orgIdForEmail(): Promise<string> {
    return this.orgId;
  }
  async listOrgs(): Promise<OrgSummary[]> {
    return [{ id: this.orgId, name: this.name }];
  }
}
