export * from './domain/node';
export * from './domain/quota';
export {
  categoryOf,
  extensionOf,
  isEmptyQuery,
  matchesDriveQuery,
  parseDriveQuery,
  parseSize,
  scoreDriveMatch,
  type DriveCategory,
  type DriveQuery,
} from './domain/search';
export {
  DriveService,
  type Breadcrumb,
  type DriveActor,
  type DriveDeps,
  type DriveSearchHit,
  type DriveSearchOptions,
  type DriveSearchResults,
  type DriveUpload,
  type DriveUsage,
  type FolderListing,
  type OrgStorageRow,
  type StorageOverview,
} from './application/drive-service';
export type {
  Clock,
  DiskMonitor,
  DriveBlobStore,
  DriveRepo,
  IdGenerator,
  OrgDirectory,
  OrgSummary,
  QuotaOverrideStore,
  StoredDriveBlob,
} from './ports/outbound/ports';
export {
  FixedDiskMonitor,
  InMemoryDriveBlobStore,
  InMemoryDriveRepo,
  InMemoryQuotaOverrideStore,
  RandomIds,
  SequentialIds,
  SingleOrgDirectory,
  SystemClock,
} from './adapters/outbound/in-memory';
export { FileDriveRepo, FileQuotaOverrideStore } from './adapters/outbound/file-store';
export { FileDriveBlobStore } from './adapters/outbound/file-blob-store';
export { StatfsDiskMonitor } from './adapters/outbound/statfs-disk';

import { DriveService, type DriveDeps } from './application/drive-service';
import { DEFAULT_DISK_RESERVE_BYTES, DEFAULT_POOL_BYTES, type QuotaPolicy } from './domain/quota';
import {
  FixedDiskMonitor,
  InMemoryDriveBlobStore,
  InMemoryDriveRepo,
  InMemoryQuotaOverrideStore,
  RandomIds,
  SingleOrgDirectory,
  SystemClock,
} from './adapters/outbound/in-memory';

/**
 * The quota policy from env: `STORAGE_POOL_BYTES` (default 50 GB — the pool dedicated to Drive and
 * divided between the organisations) and `STORAGE_DISK_RESERVE_BYTES` (default 2 GB of volume
 * head-room uploads may never eat into). Invalid values fall back to the defaults.
 */
export function quotaPolicyFromEnv(env: Record<string, string | undefined>): QuotaPolicy {
  const parse = (raw: string | undefined, fallback: number): number => {
    const n = Number(raw?.trim());
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
  };
  return {
    poolBytes: parse(env.STORAGE_POOL_BYTES, DEFAULT_POOL_BYTES),
    diskReserveBytes: parse(env.STORAGE_DISK_RESERVE_BYTES, DEFAULT_DISK_RESERVE_BYTES),
  };
}

/** In-memory defaults for tests/demo; production overrides repo, blobs, overrides, disk, orgs. */
export function createDrive(overrides: Partial<DriveDeps> = {}): {
  service: DriveService;
  deps: DriveDeps;
} {
  const deps: DriveDeps = {
    repo: overrides.repo ?? new InMemoryDriveRepo(),
    blobs: overrides.blobs ?? new InMemoryDriveBlobStore(),
    overrides: overrides.overrides ?? new InMemoryQuotaOverrideStore(),
    disk: overrides.disk ?? new FixedDiskMonitor(null),
    orgs: overrides.orgs ?? new SingleOrgDirectory(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
    policy: overrides.policy ?? quotaPolicyFromEnv(process.env),
  };
  return { service: new DriveService(deps), deps };
}
