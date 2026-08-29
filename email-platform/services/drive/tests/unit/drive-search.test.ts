import { describe, expect, it } from 'vitest';
import {
  DriveService,
  FixedDiskMonitor,
  InMemoryDriveBlobStore,
  InMemoryDriveRepo,
  InMemoryQuotaOverrideStore,
  SequentialIds,
  SingleOrgDirectory,
  type DriveDeps,
} from '../../src/index';

const ALICE = { email: 'alice@acme.com' };
const BOB = { email: 'bob@acme.com' };

function harness(overrides: Partial<DriveDeps> = {}) {
  const deps: DriveDeps = {
    repo: new InMemoryDriveRepo(),
    blobs: new InMemoryDriveBlobStore(),
    overrides: new InMemoryQuotaOverrideStore(),
    disk: new FixedDiskMonitor(null),
    orgs: new SingleOrgDirectory(),
    clock: { now: () => new Date('2026-08-17T10:00:00.000Z') },
    ids: new SequentialIds(),
    policy: { poolBytes: 1_000_000, diskReserveBytes: 0 },
    ...overrides,
  };
  return { service: new DriveService(deps), deps };
}

function upload(
  service: DriveService,
  actor: { email: string },
  filename: string,
  parentId: string | null = null,
  contentType = 'application/octet-stream',
  size = 16,
) {
  return service.upload(actor, parentId, {
    filename,
    contentType,
    bytes: new Uint8Array(size).fill(65),
  });
}

describe('search', () => {
  it('finds a file anywhere in the Drive and reports the folder it lives in', async () => {
    const { service } = harness();
    const reports = await service.createFolder(ALICE, null, 'Reports');
    const q3 = await service.createFolder(ALICE, reports.id, 'Q3');
    await upload(service, ALICE, 'budget.xlsx', q3.id);

    const results = await service.search(ALICE, 'budget');
    expect(results.total).toBe(1);
    expect(results.hits[0]?.node.name).toBe('budget.xlsx');
    expect(results.hits[0]?.path.map((c) => c.name)).toEqual(['Reports', 'Q3']);
  });

  it('matches folders as well as files', async () => {
    const { service } = harness();
    await service.createFolder(ALICE, null, 'Budget archive');
    await upload(service, ALICE, 'budget.xlsx');

    const all = await service.search(ALICE, 'budget');
    expect(all.hits.map((h) => h.node.kind).sort()).toEqual(['file', 'folder']);
    const folders = await service.search(ALICE, 'budget type:folder');
    expect(folders.hits.map((h) => h.node.name)).toEqual(['Budget archive']);
  });

  it('returns nothing for an empty query instead of the whole Drive', async () => {
    const { service } = harness();
    await upload(service, ALICE, 'a.txt');
    const results = await service.search(ALICE, '   ');
    expect(results.total).toBe(0);
    expect(results.hits).toEqual([]);
  });

  it('never returns another user’s files', async () => {
    const { service } = harness();
    await upload(service, ALICE, 'secret-plan.txt');
    const results = await service.search(BOB, 'secret');
    expect(results.hits).toEqual([]);
  });

  it('hides trashed items — including descendants of a trashed folder — unless in:trash', async () => {
    const { service } = harness();
    const folder = await service.createFolder(ALICE, null, 'Old');
    const inside = await upload(service, ALICE, 'old-notes.txt', folder.id);
    await service.trash(ALICE, folder.id);

    const live = await service.search(ALICE, 'old');
    expect(live.hits).toEqual([]);

    const trashed = await service.search(ALICE, 'old in:trash');
    expect(trashed.hits.map((h) => h.node.id).sort()).toEqual([folder.id, inside.id].sort());
  });

  it('scopes to one folder and everything under it', async () => {
    const { service } = harness();
    const work = await service.createFolder(ALICE, null, 'Work');
    const deep = await service.createFolder(ALICE, work.id, 'Deep');
    const inside = await upload(service, ALICE, 'plan.txt', deep.id);
    await upload(service, ALICE, 'plan.txt');

    const scoped = await service.search(ALICE, 'plan', { withinFolderId: work.id });
    expect(scoped.hits.map((h) => h.node.id)).toEqual([inside.id]);

    const everywhere = await service.search(ALICE, 'plan');
    expect(everywhere.total).toBe(2);
  });

  it('rejects a scope folder owned by someone else as not-found', async () => {
    const { service } = harness();
    const secret = await service.createFolder(ALICE, null, 'Secret');
    await expect(service.search(BOB, 'anything', { withinFolderId: secret.id })).rejects.toThrow(
      /not found/i,
    );
  });

  it('ranks the closest name match first', async () => {
    const { service } = harness();
    await upload(service, ALICE, 'my-report-draft-v2.txt');
    await upload(service, ALICE, 'report.txt');
    await upload(service, ALICE, 'reporting.txt');

    const results = await service.search(ALICE, 'report');
    expect(results.hits.map((h) => h.node.name)).toEqual([
      'report.txt',
      'reporting.txt',
      'my-report-draft-v2.txt',
    ]);
  });

  it('filters by file family and extension without any free text', async () => {
    const { service } = harness();
    await upload(service, ALICE, 'holiday.png', null, 'image/png');
    await upload(service, ALICE, 'contract.pdf', null, 'application/pdf');

    const images = await service.search(ALICE, 'type:image');
    expect(images.hits.map((h) => h.node.name)).toEqual(['holiday.png']);
    const pdfs = await service.search(ALICE, 'ext:pdf');
    expect(pdfs.hits.map((h) => h.node.name)).toEqual(['contract.pdf']);
  });

  it('caps results at the limit but still reports the true total', async () => {
    const { service } = harness();
    for (let i = 0; i < 5; i += 1) await upload(service, ALICE, `note-${i}.txt`);

    const results = await service.search(ALICE, 'note', { limit: 2 });
    expect(results.hits).toHaveLength(2);
    expect(results.total).toBe(5);
    expect(results.truncated).toBe(true);
  });
});
