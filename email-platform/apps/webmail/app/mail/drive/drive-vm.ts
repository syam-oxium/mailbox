import { platform } from '@app/lib/platform';
import type { DriveNode, DriveSearchResults, FolderListing } from '@email-platform/drive';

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

/** One search hit: the entry plus where it lives, so results can be read without opening folders. */
export interface DriveSearchEntryVM extends DriveEntryVM {
  /** "My Drive / Reports / Q3" — the containing folder’s full path. */
  locationLabel: string;
  /** Containing folder id, or null when the hit sits at the top of My Drive. */
  locationId: string | null;
  /** The hit was found in the trash (itself trashed, or inside a trashed folder). */
  inTrash: boolean;
}

export interface DriveSearchVM {
  entries: DriveSearchEntryVM[];
  /** Matches found before the display limit was applied. */
  total: number;
  truncated: boolean;
}

export function toSearchVMs(results: DriveSearchResults): DriveSearchVM {
  const inTrash = results.query.inTrash === true;
  return {
    entries: results.hits.map((hit) => ({
      ...toEntryVM(hit.node),
      locationLabel: ['My Drive', ...hit.path.map((c) => c.name)].join(' / '),
      locationId: hit.path.length > 0 ? (hit.path[hit.path.length - 1]?.id ?? null) : null,
      inTrash,
    })),
    total: results.total,
    truncated: results.truncated,
  };
}
