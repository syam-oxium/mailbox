import { NotFoundError, ValidationError } from '@email-platform/domain-core/errors';
import { compareNodes, isLive, type DriveNode } from '../domain/node';
import {
  isShareActive,
  normalizeShareAccess,
  normalizeShareExpiry,
  normalizeSharePassword,
  ShareDownloadNotAllowedError,
  SharePasswordIncorrectError,
  SharePasswordRequiredError,
  shareStatus,
  type ShareAccess,
  type ShareLink,
  type ShareStatus,
} from '../domain/share';
import type {
  Clock,
  DriveBlobStore,
  DriveRepo,
  DriveShareStore,
  IdGenerator,
  ShareSecrets,
  StoredDriveBlob,
} from '../ports/outbound/ports';
import { ownerOf, type Breadcrumb, type DriveActor } from './drive-service';

export interface DriveShareDeps {
  repo: DriveRepo;
  blobs: DriveBlobStore;
  shares: DriveShareStore;
  secrets: ShareSecrets;
  clock: Clock;
  ids: IdGenerator;
}

/** How a visitor proves they may open a locked link: the typed password, or a replayed grant. */
export interface ShareAuth {
  password?: string | null;
  grant?: string | null;
}

/** One entry inside a shared folder, stripped of owner/org/blob internals before it goes public. */
export interface SharedEntry {
  id: string;
  name: string;
  kind: 'folder' | 'file';
  sizeBytes: number;
  contentType: string;
  updatedAt: string;
}

/** What a visitor holding the link is allowed to see. */
export interface SharedView {
  shareId: string;
  access: ShareAccess;
  /** Email of the person who shared it — shown so a visitor knows who sent the link. */
  sharedBy: string;
  expiresAt: string | null;
  /** The shared node itself: a file, or the root of the shared folder. */
  root: SharedEntry;
  /** The folder being browsed inside the share; null when sitting on the shared root. */
  folder: SharedEntry | null;
  /** Shared root → open folder (the root first, so the visitor can always walk back). */
  breadcrumb: Breadcrumb[];
  /** Children of the open folder; empty for a file share. */
  entries: SharedEntry[];
}

/** One link in the owner's management list. */
export interface ShareLinkSummary {
  id: string;
  nodeId: string;
  nodeName: string;
  token: string;
  access: ShareAccess;
  hasPassword: boolean;
  expiresAt: string | null;
  createdAt: string;
  revokedAt: string | null;
  status: ShareStatus;
  accessCount: number;
  lastAccessedAt: string | null;
}

export interface ShareLinkOptions {
  access?: ShareAccess;
  /** Plain-text password to lock the link with; null/undefined leaves it open. */
  password?: string | null;
  expiresAt?: string | null;
}

export interface ShareLinkPatch {
  access?: ShareAccess;
  /** `undefined` leaves the password alone, `null` removes it, a string sets a new one. */
  password?: string | null;
  /** `undefined` leaves the expiry alone, `null` makes the link permanent. */
  expiresAt?: string | null;
}

/**
 * Drive link sharing (SYS-DRV-002): capability links that let someone without an account reach
 * one file, or one folder and the live subtree beneath it. Read-only, always — a link can list
 * and (when the owner allows it) download, never write. It can be locked with a password, given
 * an expiry, revoked, and it dies with the node it points at.
 *
 * Split from DriveService because the two speak to different audiences: that one answers the
 * signed-in owner, this one answers strangers, where the invariant is that nothing — not a
 * revoked link, an expired one, a trashed file, or an id from someone else's Drive — may be
 * distinguishable from "this link does not exist".
 */
export class DriveShareService {
  constructor(private readonly deps: DriveShareDeps) {}

  // ── The owner's side ──────────────────────────────────────────────────────

  /**
   * Mint a capability link to one node. Sharing is read-only and the link never widens: a folder
   * link reaches exactly the live subtree under it, a file link exactly that file.
   */
  async createShareLink(
    actor: DriveActor,
    nodeId: string,
    options: ShareLinkOptions = {},
  ): Promise<ShareLink> {
    const owner = ownerOf(actor);
    const node = await this.ownedNode(owner, nodeId);
    if (!isLive(node)) {
      throw new ValidationError('Restore this item from the trash before sharing it.');
    }
    const now = this.deps.clock.now().toISOString();
    const password = options.password ? normalizeSharePassword(options.password) : null;
    const link: ShareLink = {
      id: this.deps.ids.next('shr'),
      nodeId: node.id,
      ownerEmail: owner,
      token: this.deps.secrets.mintToken(),
      access: normalizeShareAccess(options.access ?? 'download'),
      passwordHash: password === null ? null : await this.deps.secrets.hashPassword(password),
      unlockSecret: password === null ? null : this.deps.secrets.mintGrant(),
      expiresAt: normalizeShareExpiry(options.expiresAt ?? null, now),
      createdAt: now,
      updatedAt: now,
      revokedAt: null,
      accessCount: 0,
      lastAccessedAt: null,
    };
    await this.deps.shares.save(link);
    return link;
  }

  /** The owner's links — for one node, or (nodeId omitted) every link they hold. Newest first. */
  async listShareLinks(actor: DriveActor, nodeId?: string): Promise<ShareLinkSummary[]> {
    const owner = ownerOf(actor);
    const [links, mine] = await Promise.all([
      this.deps.shares.listByOwner(owner),
      this.deps.repo.listByOwner(owner),
    ]);
    const byId = new Map(mine.map((n) => [n.id, n]));
    const now = this.deps.clock.now().toISOString();
    return links
      .filter((l) => (nodeId === undefined || l.nodeId === nodeId) && byId.has(l.nodeId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((link) => ({
        id: link.id,
        nodeId: link.nodeId,
        nodeName: byId.get(link.nodeId)?.name ?? '',
        token: link.token,
        access: link.access,
        hasPassword: link.passwordHash !== null,
        expiresAt: link.expiresAt,
        createdAt: link.createdAt,
        revokedAt: link.revokedAt,
        status: shareStatus(link, now),
        accessCount: link.accessCount,
        lastAccessedAt: link.lastAccessedAt,
      }));
  }

  /**
   * Change a link's access level, password or expiry. Touching the password rotates the unlock
   * grant, so everyone who already typed the old one is locked out again.
   */
  async updateShareLink(
    actor: DriveActor,
    shareId: string,
    patch: ShareLinkPatch,
  ): Promise<ShareLink> {
    const link = await this.ownedShare(ownerOf(actor), shareId);
    const now = this.deps.clock.now().toISOString();
    let passwordHash = link.passwordHash;
    let unlockSecret = link.unlockSecret;
    if (patch.password !== undefined) {
      if (patch.password === null) {
        passwordHash = null;
        unlockSecret = null;
      } else {
        passwordHash = await this.deps.secrets.hashPassword(normalizeSharePassword(patch.password));
        unlockSecret = this.deps.secrets.mintGrant();
      }
    }
    const updated: ShareLink = {
      ...link,
      access: patch.access === undefined ? link.access : normalizeShareAccess(patch.access),
      passwordHash,
      unlockSecret,
      expiresAt:
        patch.expiresAt === undefined ? link.expiresAt : normalizeShareExpiry(patch.expiresAt, now),
      updatedAt: now,
    };
    await this.deps.shares.save(updated);
    return updated;
  }

  /** Switch the link off immediately. The row stays so the owner can see it existed. */
  async revokeShareLink(actor: DriveActor, shareId: string): Promise<ShareLink> {
    const link = await this.ownedShare(ownerOf(actor), shareId);
    if (link.revokedAt !== null) return link;
    const now = this.deps.clock.now().toISOString();
    const updated: ShareLink = { ...link, revokedAt: now, updatedAt: now };
    await this.deps.shares.save(updated);
    return updated;
  }

  /** Forget a link entirely (its token can never be resurrected). */
  async deleteShareLink(actor: DriveActor, shareId: string): Promise<void> {
    const link = await this.ownedShare(ownerOf(actor), shareId);
    await this.deps.shares.delete(link.id);
  }

  // ── The public (no account) side ──────────────────────────────────────────

  /**
   * Exchange a link password for an unlock grant the visitor's browser can replay — so the
   * password is typed once and never travels again (least of all in a URL).
   */
  async unlockShare(token: string, password: string): Promise<{ shareId: string; grant: string }> {
    const { link } = await this.activeShare(token);
    if (link.passwordHash === null || link.unlockSecret === null) {
      // Not locked: hand back nothing to replay rather than pretending the password mattered.
      return { shareId: link.id, grant: '' };
    }
    if (!(await this.deps.secrets.verifyPassword(password, link.passwordHash))) {
      throw new SharePasswordIncorrectError();
    }
    return { shareId: link.id, grant: link.unlockSecret };
  }

  /**
   * What the holder of `token` may see, optionally one folder deep inside a shared folder.
   * Everything that is not visible — unknown token, revoked, expired, trashed, deleted, or a
   * folder outside the share — reads as the same "not found", so a link never maps the Drive.
   */
  async openShare(
    token: string,
    auth: ShareAuth = {},
    folderId: string | null = null,
  ): Promise<SharedView> {
    const { link, root, mine } = await this.activeShare(token);
    await this.authorizeShare(link, auth);

    const byId = new Map(mine.map((n) => [n.id, n]));
    let folder: DriveNode | null = null;
    if (folderId !== null && folderId !== root.id) {
      const target = byId.get(folderId);
      if (
        !target ||
        target.kind !== 'folder' ||
        !isLive(target) ||
        !isWithinShare(target, root.id, byId)
      ) {
        throw new NotFoundError('Item not found.');
      }
      folder = target;
    }
    const open = folder ?? root;
    const entries =
      open.kind === 'folder'
        ? mine.filter((n) => n.parentId === open.id && isLive(n)).sort(compareNodes)
        : [];

    await this.recordShareAccess(link);
    return {
      shareId: link.id,
      access: link.access,
      sharedBy: link.ownerEmail,
      expiresAt: link.expiresAt,
      root: toSharedEntry(root),
      folder: folder === null ? null : toSharedEntry(folder),
      breadcrumb: shareBreadcrumb(root, folder, byId),
      entries: entries.map(toSharedEntry),
    };
  }

  /** Bytes of one file reachable through the link — only when the link allows downloads. */
  async downloadShared(
    token: string,
    nodeId: string,
    auth: ShareAuth = {},
  ): Promise<StoredDriveBlob> {
    const { link, root, mine } = await this.activeShare(token);
    await this.authorizeShare(link, auth);
    if (link.access !== 'download') throw new ShareDownloadNotAllowedError();

    const byId = new Map(mine.map((n) => [n.id, n]));
    const node = nodeId === root.id ? root : byId.get(nodeId);
    if (!node || !isLive(node) || !isWithinShare(node, root.id, byId)) {
      throw new NotFoundError('Item not found.');
    }
    if (node.kind !== 'file' || !node.blobId) {
      throw new ValidationError('Folders cannot be downloaded.');
    }
    const blob = await this.deps.blobs.get(node.blobId);
    if (!blob) throw new NotFoundError('File content not found.');
    await this.recordShareAccess(link);
    return {
      bytes: blob.bytes,
      contentType: node.contentType ?? blob.contentType,
      filename: node.name,
    };
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  /** The actor's node, or "not found" — cross-owner ids never reveal that they exist. */
  private async ownedNode(owner: string, id: string): Promise<DriveNode> {
    const node = await this.deps.repo.get(id);
    if (!node || node.ownerEmail !== owner) throw new NotFoundError('Item not found.');
    return node;
  }

  /** The actor's link, or "not found" — a share id from another account never resolves. */
  private async ownedShare(owner: string, shareId: string): Promise<ShareLink> {
    const link = await this.deps.shares.get(shareId);
    if (!link || link.ownerEmail !== owner) throw new NotFoundError('Link not found.');
    return link;
  }

  /**
   * Resolve a visitor's token to a usable link plus its root node and the owner's node map.
   * Revoked, expired, trashed and deleted all collapse into one "not found" — the only signal a
   * stranger ever gets. Says nothing yet about the link's password.
   */
  private async activeShare(
    token: string,
  ): Promise<{ link: ShareLink; root: DriveNode; mine: DriveNode[] }> {
    const trimmed = token.trim();
    const link = trimmed === '' ? null : await this.deps.shares.findByToken(trimmed);
    if (!link || !isShareActive(link, this.deps.clock.now().toISOString())) {
      throw new NotFoundError('Link not found.');
    }
    const mine = await this.deps.repo.listByOwner(link.ownerEmail);
    const byId = new Map(mine.map((n) => [n.id, n]));
    const root = byId.get(link.nodeId);
    // A trashed ancestor takes the whole subtree off the air, exactly as it does for the owner.
    if (!root || !isReachable(root, byId)) throw new NotFoundError('Link not found.');
    return { link, root, mine };
  }

  /** Password gate: a replayed grant, else the typed password, else ask for one. */
  private async authorizeShare(link: ShareLink, auth: ShareAuth): Promise<void> {
    if (link.passwordHash === null) return;
    const grant = auth.grant ?? '';
    if (link.unlockSecret !== null && grant !== '') {
      if (this.deps.secrets.secretsMatch(grant, link.unlockSecret)) return;
    }
    const password = auth.password ?? '';
    if (password === '') throw new SharePasswordRequiredError();
    if (!(await this.deps.secrets.verifyPassword(password, link.passwordHash))) {
      throw new SharePasswordIncorrectError();
    }
  }

  /** Owner-visible activity. Best-effort: a failed counter write must not break the visitor. */
  private async recordShareAccess(link: ShareLink): Promise<void> {
    const now = this.deps.clock.now().toISOString();
    await this.deps.shares
      .save({ ...link, accessCount: link.accessCount + 1, lastAccessedAt: now })
      .catch(() => undefined);
  }
}

function toSharedEntry(node: DriveNode): SharedEntry {
  return {
    id: node.id,
    name: node.name,
    kind: node.kind,
    sizeBytes: node.sizeBytes,
    contentType: node.contentType ?? '',
    updatedAt: node.updatedAt,
  };
}

/** Live, and with no trashed or missing folder anywhere between it and the owner's Drive root. */
function isReachable(node: DriveNode, byId: Map<string, DriveNode>): boolean {
  const seen = new Set<string>();
  let cursor: DriveNode | undefined = node;
  while (cursor && !seen.has(cursor.id)) {
    if (!isLive(cursor)) return false;
    seen.add(cursor.id);
    if (cursor.parentId === null) return true;
    cursor = byId.get(cursor.parentId);
  }
  return false;
}

/**
 * Whether `node` is the shared root or sits beneath it — the containment check that stops a link
 * being pointed at an arbitrary id from the same Drive.
 */
function isWithinShare(node: DriveNode, rootId: string, byId: Map<string, DriveNode>): boolean {
  const seen = new Set<string>();
  let cursor: DriveNode | undefined = node;
  while (cursor && !seen.has(cursor.id)) {
    if (cursor.id === rootId) return true;
    if (!isLive(cursor)) return false;
    seen.add(cursor.id);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return false;
}

/** Shared root → open folder. Stops at the share root: a visitor never sees the owner's path. */
function shareBreadcrumb(
  root: DriveNode,
  folder: DriveNode | null,
  byId: Map<string, DriveNode>,
): Breadcrumb[] {
  const trail: Breadcrumb[] = [{ id: root.id, name: root.name }];
  if (!folder || folder.id === root.id) return trail;
  const below: Breadcrumb[] = [];
  const seen = new Set<string>();
  let cursor: DriveNode | undefined = folder;
  while (cursor && cursor.id !== root.id && !seen.has(cursor.id)) {
    below.unshift({ id: cursor.id, name: cursor.name });
    seen.add(cursor.id);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return [...trail, ...below];
}
