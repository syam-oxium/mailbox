import { describe, expect, it } from 'vitest';
import {
  DriveService,
  FixedDiskMonitor,
  InMemoryDriveBlobStore,
  InMemoryDriveRepo,
  InMemoryDriveShareStore,
  InMemoryQuotaOverrideStore,
  InsufficientDiskSpaceError,
  NodeShareSecrets,
  QuotaExceededError,
  SequentialIds,
  StoragePoolExhaustedError,
  type DriveBlobStore,
  type DriveDeps,
  type DriveRepo,
  type OrgDirectory,
} from '../../src/index';

/** Two organisations: acme.com → org-a, beta.com → org-b. */
const TWO_ORGS: OrgDirectory = {
  async orgIdForEmail(email: string) {
    return email.endsWith('@beta.com') ? 'org-b' : 'org-a';
  },
  async listOrgs() {
    return [
      { id: 'org-a', name: 'Acme' },
      { id: 'org-b', name: 'Beta' },
    ];
  },
};

const ALICE = { email: 'alice@acme.com' };
const BOB = { email: 'bob@beta.com' };

function harness(overrides: Partial<DriveDeps> = {}) {
  const deps: DriveDeps = {
    repo: new InMemoryDriveRepo(),
    blobs: new InMemoryDriveBlobStore(),
    overrides: new InMemoryQuotaOverrideStore(),
    disk: new FixedDiskMonitor(null),
    orgs: TWO_ORGS,
    shares: new InMemoryDriveShareStore(),
    secrets: new NodeShareSecrets(),
    clock: { now: () => new Date('2026-08-17T10:00:00.000Z') },
    ids: new SequentialIds(),
    // A tiny pool keeps the byte math readable: 1000 bytes split 500/500 between the two orgs.
    policy: { poolBytes: 1000, diskReserveBytes: 0 },
    ...overrides,
  };
  return { service: new DriveService(deps), deps };
}

function bytes(n: number): Uint8Array {
  return new Uint8Array(n).fill(65);
}

async function uploadFile(
  service: DriveService,
  actor: { email: string },
  size: number,
  parentId: string | null = null,
  filename = `file-${size}.bin`,
) {
  return service.upload(actor, parentId, {
    filename,
    contentType: 'application/octet-stream',
    bytes: bytes(size),
  });
}

describe('folders and listing', () => {
  it('creates folders and lists folders before files, alphabetically', async () => {
    const { service } = harness();
    await service.createFolder(ALICE, null, 'Reports');
    await service.createFolder(ALICE, null, 'archive');
    await uploadFile(service, ALICE, 10, null, 'a-file.txt');

    const listing = await service.listFolder(ALICE, null);
    expect(listing.folder).toBeNull();
    expect(listing.entries.map((e) => e.name)).toEqual(['archive', 'Reports', 'a-file.txt']);
  });

  it('walks breadcrumbs from the root to the open folder', async () => {
    const { service } = harness();
    const a = await service.createFolder(ALICE, null, 'A');
    const b = await service.createFolder(ALICE, a.id, 'B');
    const listing = await service.listFolder(ALICE, b.id);
    expect(listing.breadcrumb.map((c) => c.name)).toEqual(['A', 'B']);
  });

  it('never shows another user their colleague’s files', async () => {
    const { service } = harness();
    await uploadFile(service, ALICE, 10);
    const listing = await service.listFolder(BOB, null);
    expect(listing.entries).toEqual([]);
  });

  it('rejects listing a folder owned by someone else as not-found (no existence leak)', async () => {
    const { service } = harness();
    const secret = await service.createFolder(ALICE, null, 'Secret');
    await expect(service.listFolder(BOB, secret.id)).rejects.toThrow(/not found/i);
  });
});

describe('upload, download, rename, move', () => {
  it('uploads into a folder and downloads the same bytes back under the current name', async () => {
    const { service } = harness();
    const folder = await service.createFolder(ALICE, null, 'Docs');
    const file = await uploadFile(service, ALICE, 42, folder.id, 'plan.pdf');
    expect(file.sizeBytes).toBe(42);

    await service.rename(ALICE, file.id, 'renamed.pdf');
    const download = await service.download(ALICE, file.id);
    expect(download.filename).toBe('renamed.pdf');
    expect(download.bytes.byteLength).toBe(42);
  });

  it('moves a file between folders and rejects moving a folder inside itself', async () => {
    const { service } = harness();
    const a = await service.createFolder(ALICE, null, 'A');
    const b = await service.createFolder(ALICE, a.id, 'B');
    const file = await uploadFile(service, ALICE, 5, a.id);

    await service.move(ALICE, file.id, b.id);
    expect((await service.listFolder(ALICE, b.id)).entries.map((e) => e.id)).toContain(file.id);

    await expect(service.move(ALICE, a.id, b.id)).rejects.toThrow(/inside itself/i);
  });

  it('rejects uploads into a file or a missing parent', async () => {
    const { service } = harness();
    const file = await uploadFile(service, ALICE, 5);
    await expect(uploadFile(service, ALICE, 5, file.id)).rejects.toThrow(/folder/i);
    await expect(uploadFile(service, ALICE, 5, 'nope')).rejects.toThrow(/not found/i);
  });
});

describe('the 50GB pool divided between organisations', () => {
  it('gives each organisation an equal share and enforces it', async () => {
    const { service } = harness();
    await uploadFile(service, ALICE, 400);
    // org-a's share is 500 of the 1000-byte pool: 400 used + 200 more must fail…
    await expect(uploadFile(service, ALICE, 200)).rejects.toThrow(QuotaExceededError);
    // …while org-b's own share is untouched.
    await expect(uploadFile(service, BOB, 200)).resolves.toBeDefined();
  });

  it('respects an admin-pinned quota override', async () => {
    const { service, deps } = harness();
    await service.setOrgQuota('org-a', 100);
    await expect(uploadFile(service, ALICE, 150)).rejects.toThrow(QuotaExceededError);
    // org-b now gets the remaining 900.
    await expect(uploadFile(service, BOB, 600)).resolves.toBeDefined();
    expect((await deps.overrides.all())['org-a']).toBe(100);

    await service.setOrgQuota('org-a', null);
    await expect(uploadFile(service, ALICE, 150)).resolves.toBeDefined();
  });

  it('rejects overrides that are negative or exceed the pool', async () => {
    const { service } = harness();
    await expect(service.setOrgQuota('org-a', -1)).rejects.toThrow(/quota/i);
    await expect(service.setOrgQuota('org-a', 2000)).rejects.toThrow(/pool/i);
  });

  it('never lets the pool as a whole overflow, even with generous overrides', async () => {
    const { service } = harness();
    await service.setOrgQuota('org-a', 1000);
    await service.setOrgQuota('org-b', 1000);
    await uploadFile(service, ALICE, 700);
    await expect(uploadFile(service, BOB, 400)).rejects.toThrow(StoragePoolExhaustedError);
  });

  it('refuses uploads that would eat into the server disk reserve', async () => {
    const { service } = harness({
      disk: new FixedDiskMonitor(300),
      policy: { poolBytes: 1000, diskReserveBytes: 250 },
    });
    await expect(uploadFile(service, ALICE, 100)).rejects.toThrow(InsufficientDiskSpaceError);
    await expect(uploadFile(service, ALICE, 40)).resolves.toBeDefined();
  });

  it('reports usage against the organisation share', async () => {
    const { service } = harness();
    await uploadFile(service, ALICE, 123);
    const usage = await service.usage(ALICE);
    expect(usage).toMatchObject({
      orgId: 'org-a',
      usedBytes: 123,
      quotaBytes: 500,
      poolBytes: 1000,
    });
  });
});

describe('trash', () => {
  it('hides trashed items from live listings but keeps counting their bytes', async () => {
    const { service } = harness();
    const file = await uploadFile(service, ALICE, 450);
    await service.trash(ALICE, file.id);

    expect((await service.listFolder(ALICE, null)).entries).toEqual([]);
    expect((await service.listTrash(ALICE)).map((e) => e.id)).toEqual([file.id]);
    // Bytes in the trash still occupy the org share (450 of 500) — Google Drive semantics.
    await expect(uploadFile(service, ALICE, 100)).rejects.toThrow(QuotaExceededError);
  });

  it('restores a trashed item, falling back to the root when its folder is gone', async () => {
    const { service } = harness();
    const folder = await service.createFolder(ALICE, null, 'Docs');
    const file = await uploadFile(service, ALICE, 10, folder.id);
    await service.trash(ALICE, file.id);
    await service.trash(ALICE, folder.id);

    await service.restore(ALICE, file.id);
    const root = await service.listFolder(ALICE, null);
    expect(root.entries.map((e) => e.id)).toEqual([file.id]);
  });

  it('delete-forever removes the whole subtree, its blobs, and frees the quota', async () => {
    const { service, deps } = harness();
    const folder = await service.createFolder(ALICE, null, 'Big');
    const file = await uploadFile(service, ALICE, 450, folder.id);
    await service.trash(ALICE, folder.id);

    await expect(service.deleteForever(ALICE, file.id)).rejects.toThrow(/trash/i);
    await service.deleteForever(ALICE, folder.id);

    expect(await deps.repo.all()).toEqual([]);
    expect(await deps.blobs.get(file.blobId as string)).toBeNull();
    await expect(uploadFile(service, ALICE, 450)).resolves.toBeDefined();
  });

  it('empty-trash clears every trashed root for the owner only', async () => {
    const { service } = harness();
    const mine = await uploadFile(service, ALICE, 10);
    const theirs = await uploadFile(service, BOB, 10);
    await service.trash(ALICE, mine.id);
    await service.trash(BOB, theirs.id);

    await service.emptyTrash(ALICE);
    expect(await service.listTrash(ALICE)).toEqual([]);
    expect((await service.listTrash(BOB)).map((e) => e.id)).toEqual([theirs.id]);
  });
});

describe('admin storage overview', () => {
  it('summarises the pool, per-org usage and quotas', async () => {
    const { service } = harness({ disk: new FixedDiskMonitor(5000) });
    await uploadFile(service, ALICE, 100);
    await uploadFile(service, BOB, 50);
    await service.setOrgQuota('org-b', 200);

    const overview = await service.storageOverview();
    expect(overview.poolBytes).toBe(1000);
    expect(overview.usedBytes).toBe(150);
    expect(overview.diskFreeBytes).toBe(5000);
    const byId = new Map(overview.orgs.map((o) => [o.id, o]));
    expect(byId.get('org-a')).toMatchObject({
      name: 'Acme',
      usedBytes: 100,
      quotaBytes: 800,
      overrideBytes: null,
      fileCount: 1,
    });
    expect(byId.get('org-b')).toMatchObject({ usedBytes: 50, quotaBytes: 200, overrideBytes: 200 });
  });
});

describe('review fixes: races, orphaned blobs, folder listing', () => {
  it('serializes concurrent uploads so they cannot jointly exceed the org quota', async () => {
    // org-a's share is 500; five parallel 200-byte uploads each fit alone but not together.
    const { service } = harness();
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) => uploadFile(service, ALICE, 200, null, `p${i}.bin`)),
    );
    const admitted = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(admitted.length).toBe(2);
    expect(rejected.length).toBe(3);
    for (const r of rejected) expect(r.reason).toBeInstanceOf(QuotaExceededError);
    expect((await service.usage(ALICE)).usedBytes).toBe(400);
  });

  it('serializes concurrent uploads across orgs so they cannot jointly exhaust the pool', async () => {
    // Pin quotas so each org alone could hold 800 of the 1000-byte pool: two parallel 600-byte
    // uploads pass their org gates but only one may pass the shared pool gate.
    const { service } = harness();
    await service.setOrgQuota('org-a', 800);
    await service.setOrgQuota('org-b', 800);
    const results = await Promise.allSettled([
      uploadFile(service, ALICE, 600),
      uploadFile(service, BOB, 600),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled').length).toBe(1);
    const rejection = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rejection?.reason).toBeInstanceOf(StoragePoolExhaustedError);
  });

  it('deletes the stored blob when saving the node fails, instead of orphaning bytes', async () => {
    const blobs = new InMemoryDriveBlobStore();
    const putIds: string[] = [];
    const deletedIds: string[] = [];
    const trackingBlobs: DriveBlobStore = {
      put: async (data, meta) => {
        const stored = await blobs.put(data, meta);
        putIds.push(stored.id);
        return stored;
      },
      get: (id) => blobs.get(id),
      delete: async (id) => {
        deletedIds.push(id);
        await blobs.delete(id);
      },
    };
    const repo = new InMemoryDriveRepo();
    const failingRepo: DriveRepo = {
      save: async () => {
        throw new Error('disk write failed');
      },
      get: (id) => repo.get(id),
      listByOwner: (owner) => repo.listByOwner(owner),
      all: () => repo.all(),
      delete: (id) => repo.delete(id),
    };
    const { service } = harness({ repo: failingRepo, blobs: trackingBlobs });

    await expect(uploadFile(service, ALICE, 10)).rejects.toThrow('disk write failed');
    expect(putIds.length).toBe(1);
    expect(deletedIds).toEqual(putIds);
    expect(await blobs.get(putIds[0] ?? '')).toBeNull();
  });

  it('lists every live folder in one call, excluding files and trashed folders', async () => {
    const { service } = harness();
    const a = await service.createFolder(ALICE, null, 'A');
    await service.createFolder(ALICE, a.id, 'Nested');
    const doomed = await service.createFolder(ALICE, null, 'Doomed');
    await service.trash(ALICE, doomed.id);
    await uploadFile(service, ALICE, 10);
    await service.createFolder(BOB, null, 'Not mine');

    const folders = await service.listFolders(ALICE);
    expect(folders.map((f) => f.name)).toEqual(['A', 'Nested']);
  });
});
