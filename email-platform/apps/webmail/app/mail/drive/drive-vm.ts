import { platform } from '@app/lib/platform';
import type {
  DriveNode,
  FolderListing,
  ShareAccess,
  ShareLinkSummary,
  ShareStatus,
} from '@email-platform/drive';

/** Client-safe view of one Drive entry (no owner/org/blob internals cross to the browser). */
export interface DriveEntryVM {
  id: string;
  name: string;
  kind: 'folder' | 'file';
  sizeBytes: number;
  contentType: string;
  updatedAt: string;
  trashedAt: string | null;
}

export interface DriveCrumbVM {
  id: string;
  name: string;
}

/** One candidate destination in the "Move to…" dialog, pre-labelled with its full path. */
export interface FolderOptionVM {
  id: string;
  label: string;
}

/**
 * Client-safe view of one share link. The token travels as a ready-made PATH (`/s/<token>`), not
 * a full URL: the browser prefixes its own origin, so no app ever has to be told its public
 * hostname. The password itself, its hash and the unlock grant never leave the server.
 */
export interface ShareLinkVM {
  id: string;
  nodeId: string;
  nodeName: string;
  path: string;
  access: ShareAccess;
  hasPassword: boolean;
  expiresAt: string | null;
  createdAt: string;
  status: ShareStatus;
  accessCount: number;
  lastAccessedAt: string | null;
}

export function toShareLinkVM(link: ShareLinkSummary): ShareLinkVM {
  return {
    id: link.id,
    nodeId: link.nodeId,
    nodeName: link.nodeName,
    path: `/s/${link.token}`,
    access: link.access,
    hasPassword: link.hasPassword,
    expiresAt: link.expiresAt,
    createdAt: link.createdAt,
    status: link.status,
    accessCount: link.accessCount,
    lastAccessedAt: link.lastAccessedAt,
  };
}

export interface DriveUsageVM {
  usedBytes: number;
  quotaBytes: number;
  poolBytes: number;
}

export function toEntryVM(node: DriveNode): DriveEntryVM {
  return {
    id: node.id,
    name: node.name,
    kind: node.kind,
    sizeBytes: node.sizeBytes,
    contentType: node.contentType ?? '',
    updatedAt: node.updatedAt,
    trashedAt: node.trashedAt,
  };
}

/**
 * Flatten the owner's live folder tree into "A / B / C" labels for the move dialog — ONE
 * listFolders scan, tree assembled in memory (a per-folder listFolder walk would be N+1 store
 * scans). Depth-first from the roots so the list reads like an indented tree; cycles (impossible
 * via the service, but this is display code) are cut by the seen-set.
 */
export async function folderOptions(email: string): Promise<FolderOptionVM[]> {
  const folders = await platform.drive.listFolders({ email });
  const byParent = new Map<string | null, DriveNode[]>();
  for (const folder of folders) {
    byParent.set(folder.parentId, [...(byParent.get(folder.parentId) ?? []), folder]);
  }
  const options: FolderOptionVM[] = [];
  const seen = new Set<string>();
  const walk = (folder: DriveNode, label: string): void => {
    if (seen.has(folder.id)) return;
    seen.add(folder.id);
    options.push({ id: folder.id, label });
    for (const child of byParent.get(folder.id) ?? []) walk(child, `${label} / ${child.name}`);
  };
  for (const root of byParent.get(null) ?? []) walk(root, root.name);
  return options;
}

export async function loadUsage(email: string): Promise<DriveUsageVM> {
  const usage = await platform.drive.usage({ email });
  return {
    usedBytes: usage.usedBytes,
    quotaBytes: usage.quotaBytes,
    poolBytes: usage.poolBytes,
  };
}

export function toListingVMs(listing: FolderListing): {
  entries: DriveEntryVM[];
  breadcrumb: DriveCrumbVM[];
} {
  return {
    entries: listing.entries.map(toEntryVM),
    breadcrumb: listing.breadcrumb.map((c) => ({ id: c.id, name: c.name })),
  };
}
