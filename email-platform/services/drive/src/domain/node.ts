import { ValidationError } from '@email-platform/domain-core/errors';

/**
 * One entry in a user's Drive — a folder or a file. Files reference their bytes by blob id (bytes
 * live in the DriveBlobStore, never here). Nodes are owned by exactly one user and accounted
 * against exactly one organisation (the org the owner's mail domain belongs to, resolved at
 * creation). `parentId: null` means the root of the owner's Drive. Trashing marks only the trash
 * ROOT — descendants stay attached and become unreachable through live listings; their bytes still
 * count against the org quota until the subtree is deleted forever. Kept pure: no IO here.
 */

export type DriveNodeKind = 'folder' | 'file';

export interface DriveNode {
  id: string;
  /** Organisation the node's bytes are accounted against. */
  orgId: string;
  /** Owner (lower-cased email). Drive is per-user; only the owner sees the node. */
  ownerEmail: string;
  /** Containing folder id, or null at the root of the owner's Drive. */
  parentId: string | null;
  kind: DriveNodeKind;
  name: string;
  /** Files only. */
  contentType?: string;
  /** File byte size; 0 for folders. */
  sizeBytes: number;
  /** Files only: key into the DriveBlobStore. */
  blobId?: string;
  createdAt: string;
  updatedAt: string;
  /** Set on the trash ROOT only; null for live nodes (including descendants of a trashed folder). */
  trashedAt: string | null;
}

export const MAX_NODE_NAME_LENGTH = 255;

/**
 * Trim and validate a folder or file name. Rejects empties, path separators, control characters
 * and the reserved `.`/`..` names so a name can never influence a filesystem path.
 */
export function normalizeNodeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === '') throw new ValidationError('Name cannot be empty.');
  if (trimmed.length > MAX_NODE_NAME_LENGTH) {
    throw new ValidationError(`Name is too long (max ${MAX_NODE_NAME_LENGTH} characters).`);
  }
  if (trimmed === '.' || trimmed === '..') throw new ValidationError('That name is reserved.');
  // eslint-disable-next-line no-control-regex
  if (/[/\\\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new ValidationError('Name cannot contain slashes or control characters.');
  }
  return trimmed;
}

/** Live = not inside the trash (only trash roots carry `trashedAt`; see the module doc). */
export function isLive(node: DriveNode): boolean {
  return node.trashedAt === null;
}

/** Folders first, then case-insensitive by name — the listing order of every Drive view. */
export function compareNodes(a: DriveNode, b: DriveNode): number {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}
