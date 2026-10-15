export * from './domain/node';
export * from './domain/quota';
export * from './domain/share';
export {
  DriveService,
  type Breadcrumb,
  type DriveActor,
  type DriveDeps,
  type DriveUpload,
  type DriveUsage,
  type FolderListing,
  type OrgStorageRow,
  type StorageOverview,
} from './application/drive-service';
export {
  DriveShareService,
  type DriveShareDeps,
  type ShareAuth,
  type SharedEntry,
  type SharedView,
  type ShareLinkOptions,
  type ShareLinkPatch,
  type ShareLinkSummary,
} from './application/share-service';
export type {
  Clock,
  DiskMonitor,
  DriveBlobStore,
  DriveRepo,
  DriveShareStore,
  IdGenerator,
  OrgDirectory,
  OrgSummary,
  QuotaOverrideStore,
  ShareSecrets,
  StoredDriveBlob,
} from './ports/outbound/ports';
export {
  FixedDiskMonitor,
  InMemoryDriveBlobStore,
  InMemoryDriveRepo,
  InMemoryDriveShareStore,
  InMemoryQuotaOverrideStore,
  RandomIds,
  SequentialIds,
  SingleOrgDirectory,
  SystemClock,
} from './adapters/outbound/in-memory';
export {
  FileDriveRepo,
  FileDriveShareStore,
  FileQuotaOverrideStore,
} from './adapters/outbound/file-store';
export { NodeShareSecrets } from './adapters/outbound/share-secrets';
export { FileDriveBlobStore } from './adapters/outbound/file-blob-store';
export { StatfsDiskMonitor } from './adapters/outbound/statfs-disk';

import { DriveService, type DriveDeps } from './application/drive-service';
import { DriveShareService } from './application/share-service';
import { DEFAULT_DISK_RESERVE_BYTES, DEFAULT_POOL_BYTES, type QuotaPolicy } from './domain/quota';
import {
  FixedDiskMonitor,
  InMemoryDriveBlobStore,
  InMemoryDriveRepo,
  InMemoryDriveShareStore,
  InMemoryQuotaOverrideStore,
  RandomIds,
  SingleOrgDirectory,
  SystemClock,
} from './adapters/outbound/in-memory';
import { NodeShareSecrets } from './adapters/outbound/share-secrets';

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

/**
 * In-memory defaults for tests/demo; production overrides repo, blobs, overrides, shares, disk,
 * orgs. Both services are built over ONE set of deps: `service` answers the signed-in owner,
 * `shares` answers the holders of public links.
 */
export function createDrive(overrides: Partial<DriveDeps> = {}): {
  service: DriveService;
  shares: DriveShareService;
  deps: DriveDeps;
} {
  const deps: DriveDeps = {
    repo: overrides.repo ?? new InMemoryDriveRepo(),
    blobs: overrides.blobs ?? new InMemoryDriveBlobStore(),
    overrides: overrides.overrides ?? new InMemoryQuotaOverrideStore(),
    disk: overrides.disk ?? new FixedDiskMonitor(null),
    orgs: overrides.orgs ?? new SingleOrgDirectory(),
    shares: overrides.shares ?? new InMemoryDriveShareStore(),
    secrets: overrides.secrets ?? new NodeShareSecrets(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
    policy: overrides.policy ?? quotaPolicyFromEnv(process.env),
  };
  return { service: new DriveService(deps), shares: new DriveShareService(deps), deps };
}
