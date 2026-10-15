import { NotFoundError, ValidationError } from '@email-platform/domain-core/errors';
import { compareNodes, isLive, normalizeNodeName, type DriveNode } from '../domain/node';
import {
  computeOrgQuotas,
  formatBytes,
  InsufficientDiskSpaceError,
  QuotaExceededError,
  StoragePoolExhaustedError,
  type QuotaPolicy,
} from '../domain/quota';
import type {
  Clock,
  DiskMonitor,
  DriveBlobStore,
  DriveRepo,
  DriveShareStore,
  IdGenerator,
  OrgDirectory,
  QuotaOverrideStore,
  ShareSecrets,
  StoredDriveBlob,
} from '../ports/outbound/ports';

export interface DriveActor {
  email: string;
}

export interface DriveDeps {
  repo: DriveRepo;
  blobs: DriveBlobStore;
  overrides: QuotaOverrideStore;
  disk: DiskMonitor;
  orgs: OrgDirectory;
  shares: DriveShareStore;
  secrets: ShareSecrets;
  clock: Clock;
  ids: IdGenerator;
  policy: QuotaPolicy;
}

export interface DriveUpload {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface Breadcrumb {
  id: string;
  name: string;
}

export interface FolderListing {
  /** The open folder, or null at the root of the owner's Drive. */
  folder: DriveNode | null;
  entries: DriveNode[];
  /** Root → open folder (excludes the implicit root itself). */
  breadcrumb: Breadcrumb[];
}

export interface DriveUsage {
  orgId: string;
  usedBytes: number;
  quotaBytes: number;
  poolBytes: number;
}

export interface OrgStorageRow {
  id: string;
  name: string;
  usedBytes: number;
  quotaBytes: number;
  /** Admin-pinned quota, or null when the org takes the equal split. */
  overrideBytes: number | null;
  fileCount: number;
}

export interface StorageOverview {
  poolBytes: number;
  usedBytes: number;
  diskFreeBytes: number | null;
  diskReserveBytes: number;
  orgs: OrgStorageRow[];
}

interface OrgUsage {
  usedBytes: number;
  fileCount: number;
}

/**
 * Drive (SYS-DRV): per-user files and folders, accounted per organisation against a fixed pool of
 * server disk (50 GB by default) that is divided between the organisations — equal shares unless
 * the admin pins a per-org quota. Every upload passes three admission gates, in order: the actual
 * volume's free space (the server must never fill), the pool total, and the org's share. Trashed
 * items keep counting until deleted forever (their bytes are still on disk). Cross-owner access
 * always reads as "not found" so ids never leak existence.
 *
 * This class answers the signed-in owner. Public capability links live in DriveShareService
 * (`share-service.ts`), which shares these deps — including the share store this class prunes
 * when a subtree is deleted forever.
 */
export class DriveService {
  /**
   * Serializes upload admission + commit. The capacity gates are check-then-act across several
   * awaits; without this, concurrent uploads all read the same usage snapshot and can jointly
   * sail past the org quota, the pool, and even the disk reserve. One global chain (not per-org)
   * because the pool and disk gates span organisations. Same pattern as JsonKeyedStore.writeChain.
   */
  private uploadChain: Promise<void> = Promise.resolve();

  constructor(private readonly deps: DriveDeps) {}

  // ── Browsing ──────────────────────────────────────────────────────────────

  async listFolder(actor: DriveActor, folderId: string | null): Promise<FolderListing> {
    const owner = ownerOf(actor);
    const folder = folderId === null ? null : await this.ownedLiveFolder(owner, folderId);
    const mine = await this.deps.repo.listByOwner(owner);
    const entries = mine.filter((n) => n.parentId === folderId && isLive(n)).sort(compareNodes);
    return { folder, entries, breadcrumb: breadcrumbFor(folder, mine) };
  }

  async listTrash(actor: DriveActor): Promise<DriveNode[]> {
    const mine = await this.deps.repo.listByOwner(ownerOf(actor));
    return mine
      .filter((n) => n.trashedAt !== null)
      .sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? '') || compareNodes(a, b));
  }

  /** Every live folder the actor owns, in one scan — for building "Move to…" pickers. */
  async listFolders(actor: DriveActor): Promise<DriveNode[]> {
    const mine = await this.deps.repo.listByOwner(ownerOf(actor));
    return mine.filter((n) => n.kind === 'folder' && isLive(n)).sort(compareNodes);
  }

  // ── Creating ──────────────────────────────────────────────────────────────

  async createFolder(actor: DriveActor, parentId: string | null, name: string): Promise<DriveNode> {
    const owner = ownerOf(actor);
    if (parentId !== null) await this.ownedLiveFolder(owner, parentId);
    const now = this.deps.clock.now().toISOString();
    const node: DriveNode = {
      id: this.deps.ids.next('drv'),
      orgId: await this.deps.orgs.orgIdForEmail(owner),
      ownerEmail: owner,
      parentId,
      kind: 'folder',
      name: normalizeNodeName(name),
      sizeBytes: 0,
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
    };
    await this.deps.repo.save(node);
    return node;
  }

  async upload(actor: DriveActor, parentId: string | null, file: DriveUpload): Promise<DriveNode> {
    const owner = ownerOf(actor);
    if (parentId !== null) await this.ownedLiveFolder(owner, parentId);
    const name = normalizeNodeName(file.filename);
    if (file.bytes.byteLength === 0) throw new ValidationError('Cannot upload an empty file.');

    const orgId = await this.deps.orgs.orgIdForEmail(owner);
    return this.serialized(async () => {
      await this.ensureCapacity(orgId, file.bytes.byteLength);

      const stored = await this.deps.blobs.put(file.bytes, {
        contentType: file.contentType,
        filename: name,
      });
      const now = this.deps.clock.now().toISOString();
      const node: DriveNode = {
        id: this.deps.ids.next('drv'),
        orgId,
        ownerEmail: owner,
        parentId,
        kind: 'file',
        name,
        contentType: file.contentType,
        sizeBytes: stored.size,
        blobId: stored.id,
        createdAt: now,
        updatedAt: now,
        trashedAt: null,
      };
      try {
        await this.deps.repo.save(node);
      } catch (error: unknown) {
        // The blob is on disk but no node references it — without this, the bytes count against
        // the real volume forever while staying invisible to the quota ledger.
        await this.deps.blobs.delete(stored.id).catch(() => undefined);
        throw error;
      }
      return node;
    });
  }

  // ── Organising ────────────────────────────────────────────────────────────

  async rename(actor: DriveActor, id: string, name: string): Promise<DriveNode> {
    const node = await this.ownedNode(ownerOf(actor), id);
    const updated: DriveNode = {
      ...node,
      name: normalizeNodeName(name),
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.save(updated);
    return updated;
  }

  async move(actor: DriveActor, id: string, newParentId: string | null): Promise<DriveNode> {
    const owner = ownerOf(actor);
    const node = await this.ownedNode(owner, id);
    if (newParentId === node.id) throw new ValidationError('Cannot move a folder inside itself.');
    if (newParentId !== null) {
      const target = await this.ownedLiveFolder(owner, newParentId);
      // Walk up from the target: landing anywhere under the moved folder would create a cycle.
      const mine = new Map((await this.deps.repo.listByOwner(owner)).map((n) => [n.id, n]));
      let cursor: DriveNode | undefined = target;
      const seen = new Set<string>();
      while (cursor && !seen.has(cursor.id)) {
        if (cursor.id === node.id) {
          throw new ValidationError('Cannot move a folder inside itself.');
        }
        seen.add(cursor.id);
        cursor = cursor.parentId ? mine.get(cursor.parentId) : undefined;
      }
    }
    const updated: DriveNode = {
      ...node,
      parentId: newParentId,
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.save(updated);
    return updated;
  }

  // ── Trash ─────────────────────────────────────────────────────────────────

  async trash(actor: DriveActor, id: string): Promise<DriveNode> {
    const node = await this.ownedNode(ownerOf(actor), id);
    if (node.trashedAt !== null) return node;
    const now = this.deps.clock.now().toISOString();
    const updated: DriveNode = { ...node, trashedAt: now, updatedAt: now };
    await this.deps.repo.save(updated);
    return updated;
  }

  async restore(actor: DriveActor, id: string): Promise<DriveNode> {
    const owner = ownerOf(actor);
    const node = await this.ownedNode(owner, id);
    if (node.trashedAt === null) throw new ValidationError('This item is not in the trash.');
    // If the containing folder was itself trashed or deleted, restore to the Drive root.
    let parentId = node.parentId;
    if (parentId !== null) {
      const parent = await this.deps.repo.get(parentId);
      if (!parent || parent.ownerEmail !== owner || !isLive(parent)) parentId = null;
    }
    const updated: DriveNode = {
      ...node,
      parentId,
      trashedAt: null,
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.save(updated);
    return updated;
  }

  async deleteForever(actor: DriveActor, id: string): Promise<void> {
    const owner = ownerOf(actor);
    const node = await this.ownedNode(owner, id);
    if (node.trashedAt === null) {
      throw new ValidationError('Only items in the trash can be deleted forever.');
    }
    await this.deleteSubtree(owner, node);
  }

  async emptyTrash(actor: DriveActor): Promise<number> {
    const owner = ownerOf(actor);
    const roots = await this.listTrash(actor);
    for (const root of roots) await this.deleteSubtree(owner, root);
    return roots.length;
  }

  // ── Reading bytes ─────────────────────────────────────────────────────────

  async download(actor: DriveActor, id: string): Promise<StoredDriveBlob> {
    const node = await this.ownedNode(ownerOf(actor), id);
    if (node.kind !== 'file' || !node.blobId) {
      throw new ValidationError('Folders cannot be downloaded.');
    }
    const blob = await this.deps.blobs.get(node.blobId);
    if (!blob) throw new NotFoundError('File content not found.');
    // Serve under the node's CURRENT name so renames are reflected in downloads.
    return {
      bytes: blob.bytes,
      contentType: node.contentType ?? blob.contentType,
      filename: node.name,
    };
  }

  // ── Quota + admin ─────────────────────────────────────────────────────────

  async usage(actor: DriveActor): Promise<DriveUsage> {
    const orgId = await this.deps.orgs.orgIdForEmail(ownerOf(actor));
    const usage = usageByOrg(await this.deps.repo.all());
    const quotas = await this.quotasFor([...usage.keys(), orgId]);
    return {
      orgId,
      usedBytes: usage.get(orgId)?.usedBytes ?? 0,
      quotaBytes: quotas.get(orgId) ?? 0,
      poolBytes: this.deps.policy.poolBytes,
    };
  }

  async storageOverview(): Promise<StorageOverview> {
    const [orgList, nodes, overrides, diskFreeBytes] = await Promise.all([
      this.deps.orgs.listOrgs(),
      this.deps.repo.all(),
      this.deps.overrides.all(),
      this.deps.disk.freeBytes(),
    ]);
    const usage = usageByOrg(nodes);
    const names = new Map(orgList.map((o) => [o.id, o.name]));
    // Orgs that only exist in stored nodes (e.g. since deleted in admin) still occupy the pool.
    const ids = [...new Set([...names.keys(), ...usage.keys()])];
    const quotas = computeOrgQuotas(this.deps.policy.poolBytes, ids, overrides);
    const orgs: OrgStorageRow[] = ids
      .map((id) => ({
        id,
        name: names.get(id) || id,
        usedBytes: usage.get(id)?.usedBytes ?? 0,
        quotaBytes: quotas.get(id) ?? 0,
        overrideBytes: typeof overrides[id] === 'number' ? overrides[id] : null,
        fileCount: usage.get(id)?.fileCount ?? 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      poolBytes: this.deps.policy.poolBytes,
      usedBytes: [...usage.values()].reduce((sum, u) => sum + u.usedBytes, 0),
      diskFreeBytes,
      diskReserveBytes: this.deps.policy.diskReserveBytes,
      orgs,
    };
  }

  async setOrgQuota(orgId: string, quotaBytes: number | null): Promise<void> {
    if (quotaBytes !== null) {
      if (!Number.isFinite(quotaBytes) || quotaBytes < 0 || !Number.isInteger(quotaBytes)) {
        throw new ValidationError('Quota must be a whole number of bytes, zero or more.');
      }
      if (quotaBytes > this.deps.policy.poolBytes) {
        throw new ValidationError(
          `Quota cannot exceed the ${formatBytes(this.deps.policy.poolBytes)} storage pool.`,
        );
      }
    }
    await this.deps.overrides.set(orgId, quotaBytes);
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  /** Run `fn` after every previously queued upload has fully committed or failed. */
  private serialized<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.uploadChain.then(fn);
    this.uploadChain = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /**
   * The three admission gates, cheapest-to-recover first: real disk head-room (the server must
   * never fill, whatever the ledgers say), then the shared pool, then the org's own share.
   */
  private async ensureCapacity(orgId: string, incomingBytes: number): Promise<void> {
    const free = await this.deps.disk.freeBytes();
    if (free !== null && free - incomingBytes < this.deps.policy.diskReserveBytes) {
      throw new InsufficientDiskSpaceError(
        'The server is low on disk space. Try again later or contact your administrator.',
      );
    }
    const usage = usageByOrg(await this.deps.repo.all());
    const totalUsed = [...usage.values()].reduce((sum, u) => sum + u.usedBytes, 0);
    if (totalUsed + incomingBytes > this.deps.policy.poolBytes) {
      throw new StoragePoolExhaustedError(
        `The shared ${formatBytes(this.deps.policy.poolBytes)} Drive pool is full.`,
      );
    }
    const quotas = await this.quotasFor([...usage.keys(), orgId]);
    const quota = quotas.get(orgId) ?? 0;
    const used = usage.get(orgId)?.usedBytes ?? 0;
    if (used + incomingBytes > quota) {
      throw new QuotaExceededError(
        `Your organisation's Drive is full (${formatBytes(used)} of ${formatBytes(quota)} used). ` +
          'Empty the trash or ask your administrator for a larger share.',
      );
    }
  }

  /** Quotas over the union of directory-listed orgs and any extra ids that hold bytes. */
  private async quotasFor(extraOrgIds: string[]): Promise<Map<string, number>> {
    const [orgList, overrides] = await Promise.all([
      this.deps.orgs.listOrgs(),
      this.deps.overrides.all(),
    ]);
    const ids = [...new Set([...orgList.map((o) => o.id), ...extraOrgIds])];
    return computeOrgQuotas(this.deps.policy.poolBytes, ids, overrides);
  }

  /** The actor's node, or "not found" — cross-owner ids never reveal that they exist. */
  private async ownedNode(owner: string, id: string): Promise<DriveNode> {
    const node = await this.deps.repo.get(id);
    if (!node || node.ownerEmail !== owner) throw new NotFoundError('Item not found.');
    return node;
  }

  private async ownedLiveFolder(owner: string, id: string): Promise<DriveNode> {
    const node = await this.ownedNode(owner, id);
    if (node.kind !== 'folder') throw new ValidationError('That item is not a folder.');
    if (!isLive(node)) throw new NotFoundError('Item not found.');
    return node;
  }

  private async deleteSubtree(owner: string, root: DriveNode): Promise<void> {
    const mine = await this.deps.repo.listByOwner(owner);
    const childrenOf = new Map<string | null, DriveNode[]>();
    for (const n of mine) {
      const list = childrenOf.get(n.parentId) ?? [];
      childrenOf.set(n.parentId, [...list, n]);
    }
    const doomed: DriveNode[] = [];
    const queue: DriveNode[] = [root];
    while (queue.length > 0) {
      const next = queue.shift() as DriveNode;
      doomed.push(next);
      queue.push(...(childrenOf.get(next.id) ?? []));
    }
    for (const node of doomed) {
      if (node.kind === 'file' && node.blobId) await this.deps.blobs.delete(node.blobId);
      await this.deps.repo.delete(node.id);
    }
    // Links into the deleted subtree would otherwise outlive their nodes: dead rows the owner
    // still sees, and tokens that would come back to life if an id were ever reused.
    const gone = new Set(doomed.map((n) => n.id));
    const links = await this.deps.shares.listByOwner(owner);
    for (const link of links) {
      if (gone.has(link.nodeId)) await this.deps.shares.delete(link.id);
    }
  }
}

/** Shared with DriveShareService: one definition of "which account is this". */
export function ownerOf(actor: DriveActor): string {
  return actor.email.trim().toLowerCase();
}

function usageByOrg(nodes: DriveNode[]): Map<string, OrgUsage> {
  const usage = new Map<string, OrgUsage>();
  for (const node of nodes) {
    if (node.kind !== 'file') continue;
    const entry = usage.get(node.orgId) ?? { usedBytes: 0, fileCount: 0 };
    usage.set(node.orgId, {
      usedBytes: entry.usedBytes + node.sizeBytes,
      fileCount: entry.fileCount + 1,
    });
  }
  return usage;
}

function breadcrumbFor(folder: DriveNode | null, mine: DriveNode[]): Breadcrumb[] {
  if (!folder) return [];
  const byId = new Map(mine.map((n) => [n.id, n]));
  const trail: Breadcrumb[] = [];
  const seen = new Set<string>();
  let cursor: DriveNode | undefined = folder;
  while (cursor && !seen.has(cursor.id)) {
    trail.unshift({ id: cursor.id, name: cursor.name });
    seen.add(cursor.id);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return trail;
}
