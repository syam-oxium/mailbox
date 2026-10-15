import { describe, expect, it } from 'vitest';
import {
  DriveService,
  DriveShareService,
  FixedDiskMonitor,
  InMemoryDriveBlobStore,
  InMemoryDriveRepo,
  InMemoryDriveShareStore,
  InMemoryQuotaOverrideStore,
  NodeShareSecrets,
  SequentialIds,
  ShareDownloadNotAllowedError,
  SharePasswordIncorrectError,
  SharePasswordRequiredError,
  isShareActive,
  shareStatus,
  type DriveDeps,
  type OrgDirectory,
} from '../../src/index';

const ONE_ORG: OrgDirectory = {
  async orgIdForEmail() {
    return 'org-a';
  },
  async listOrgs() {
    return [{ id: 'org-a', name: 'Acme' }];
  },
};

const ALICE = { email: 'alice@acme.com' };
const BOB = { email: 'bob@acme.com' };

const NOW = '2026-08-17T10:00:00.000Z';
const LATER = '2026-08-18T10:00:00.000Z';

/** A clock the tests can wind forward — expiry is the one thing that needs time to pass. */
class MutableClock {
  constructor(private iso: string) {}
  now(): Date {
    return new Date(this.iso);
  }
  set(iso: string): void {
    this.iso = iso;
  }
}

/** `drive` is the owner-facing service (uploads, folders, trash); `service` is link sharing. */
function harness(overrides: Partial<DriveDeps> = {}) {
  const clock = new MutableClock(NOW);
  const deps: DriveDeps = {
    repo: new InMemoryDriveRepo(),
    blobs: new InMemoryDriveBlobStore(),
    overrides: new InMemoryQuotaOverrideStore(),
    disk: new FixedDiskMonitor(null),
    orgs: ONE_ORG,
    shares: new InMemoryDriveShareStore(),
    secrets: new NodeShareSecrets(),
    clock,
    ids: new SequentialIds(),
    policy: { poolBytes: 100_000, diskReserveBytes: 0 },
    ...overrides,
  };
  return {
    drive: new DriveService(deps),
    service: new DriveShareService(deps),
    deps,
    clock,
  };
}

async function uploadFile(
  drive: DriveService,
  actor: { email: string },
  parentId: string | null = null,
  filename = 'plan.pdf',
) {
  return drive.upload(actor, parentId, {
    filename,
    contentType: 'application/pdf',
    bytes: new Uint8Array([1, 2, 3, 4]),
  });
}

describe('share links — minting and management', () => {
  it('mints an unguessable token and lists the link against its node', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);

    const link = await service.createShareLink(ALICE, file.id);

    expect(link.token).toMatch(/^shr_[A-Za-z0-9_-]{32,}$/);
    expect(link.access).toBe('download');
    expect(link.passwordHash).toBeNull();
    expect(isShareActive(link, NOW)).toBe(true);

    const links = await service.listShareLinks(ALICE, file.id);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ nodeName: 'plan.pdf', status: 'active', hasPassword: false });
  });

  it('never shares another account’s node, and never lists their links', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);

    await expect(service.createShareLink(BOB, file.id)).rejects.toThrow('Item not found.');

    const link = await service.createShareLink(ALICE, file.id);
    expect(await service.listShareLinks(BOB)).toEqual([]);
    await expect(service.revokeShareLink(BOB, link.id)).rejects.toThrow('Link not found.');
    await expect(service.deleteShareLink(BOB, link.id)).rejects.toThrow('Link not found.');
  });

  it('refuses to share a trashed item', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);
    await drive.trash(ALICE, file.id);

    await expect(service.createShareLink(ALICE, file.id)).rejects.toThrow(
      'Restore this item from the trash before sharing it.',
    );
  });

  it('rejects an expiry in the past and an unknown access level', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);

    await expect(
      service.createShareLink(ALICE, file.id, { expiresAt: '2020-01-01T00:00:00.000Z' }),
    ).rejects.toThrow('The expiry date must be in the future.');
    await expect(
      service.createShareLink(ALICE, file.id, {
        access: 'edit' as unknown as 'view',
      }),
    ).rejects.toThrow('Choose either view-only or download access.');
  });
});

describe('share links — what a visitor can reach', () => {
  it('opens a shared file by token alone and downloads its bytes', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);
    const link = await service.createShareLink(ALICE, file.id);

    const view = await service.openShare(link.token);
    expect(view.root).toMatchObject({ name: 'plan.pdf', kind: 'file' });
    expect(view.sharedBy).toBe('alice@acme.com');
    expect(view.entries).toEqual([]);

    const blob = await service.downloadShared(link.token, file.id);
    expect(blob.filename).toBe('plan.pdf');
    expect([...blob.bytes]).toEqual([1, 2, 3, 4]);
  });

  it('browses a shared folder’s subtree, and refuses anything outside it', async () => {
    const { drive, service } = harness();
    const shared = await drive.createFolder(ALICE, null, 'Shared');
    const inner = await drive.createFolder(ALICE, shared.id, 'Inner');
    const insideFile = await uploadFile(drive, ALICE, inner.id, 'inside.pdf');
    const outside = await drive.createFolder(ALICE, null, 'Private');
    const outsideFile = await uploadFile(drive, ALICE, outside.id, 'outside.pdf');

    const link = await service.createShareLink(ALICE, shared.id);

    const root = await service.openShare(link.token);
    expect(root.entries.map((e) => e.name)).toEqual(['Inner']);
    expect(root.breadcrumb).toEqual([{ id: shared.id, name: 'Shared' }]);

    const deeper = await service.openShare(link.token, {}, inner.id);
    expect(deeper.entries.map((e) => e.name)).toEqual(['inside.pdf']);
    expect(deeper.breadcrumb.map((c) => c.name)).toEqual(['Shared', 'Inner']);
    await expect(service.downloadShared(link.token, insideFile.id)).resolves.toMatchObject({
      filename: 'inside.pdf',
    });

    // The link is a capability for ONE subtree: a sibling id is as invisible as a made-up one.
    await expect(service.openShare(link.token, {}, outside.id)).rejects.toThrow('Item not found.');
    await expect(service.downloadShared(link.token, outsideFile.id)).rejects.toThrow(
      'Item not found.',
    );
  });

  it('view-only links list the files but refuse the bytes', async () => {
    const { drive, service } = harness();
    const folder = await drive.createFolder(ALICE, null, 'Reports');
    const file = await uploadFile(drive, ALICE, folder.id, 'q3.pdf');
    const link = await service.createShareLink(ALICE, folder.id, { access: 'view' });

    const view = await service.openShare(link.token);
    expect(view.access).toBe('view');
    expect(view.entries.map((e) => e.name)).toEqual(['q3.pdf']);
    await expect(service.downloadShared(link.token, file.id)).rejects.toBeInstanceOf(
      ShareDownloadNotAllowedError,
    );
  });

  it('records each open and download for the owner', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);
    const link = await service.createShareLink(ALICE, file.id);

    await service.openShare(link.token);
    await service.downloadShared(link.token, file.id);

    const [summary] = await service.listShareLinks(ALICE, file.id);
    expect(summary?.accessCount).toBe(2);
    expect(summary?.lastAccessedAt).toBe(NOW);
  });
});

describe('share links — password protection', () => {
  it('asks for the password, rejects the wrong one, and accepts a replayed grant', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);
    const link = await service.createShareLink(ALICE, file.id, { password: 'correct horse' });

    await expect(service.openShare(link.token)).rejects.toBeInstanceOf(SharePasswordRequiredError);
    await expect(service.openShare(link.token, { password: 'nope' })).rejects.toBeInstanceOf(
      SharePasswordIncorrectError,
    );
    await expect(service.unlockShare(link.token, 'nope')).rejects.toBeInstanceOf(
      SharePasswordIncorrectError,
    );

    const { grant } = await service.unlockShare(link.token, 'correct horse');
    expect(grant).not.toBe('');
    await expect(service.openShare(link.token, { grant })).resolves.toMatchObject({
      root: { name: 'plan.pdf' },
    });
    // A forged or stale grant is simply no grant: the visitor is asked for the password again.
    await expect(service.openShare(link.token, { grant: 'forged' })).rejects.toBeInstanceOf(
      SharePasswordRequiredError,
    );
  });

  it('rotates the grant when the password changes, and clears it with the password', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);
    const link = await service.createShareLink(ALICE, file.id, { password: 'first pass' });
    const { grant } = await service.unlockShare(link.token, 'first pass');

    await service.updateShareLink(ALICE, link.id, { password: 'second pass' });
    await expect(service.openShare(link.token, { grant })).rejects.toBeInstanceOf(
      SharePasswordRequiredError,
    );

    await service.updateShareLink(ALICE, link.id, { password: null });
    await expect(service.openShare(link.token)).resolves.toMatchObject({ shareId: link.id });
  });

  it('enforces a minimum password length', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);
    await expect(service.createShareLink(ALICE, file.id, { password: 'abc' })).rejects.toThrow(
      'at least 6 characters',
    );
  });
});

describe('share links — going dark', () => {
  it('stops working when revoked, and the row stays visible to the owner', async () => {
    const { drive, service } = harness();
    const file = await uploadFile(drive, ALICE);
    const link = await service.createShareLink(ALICE, file.id);

    await service.revokeShareLink(ALICE, link.id);

    await expect(service.openShare(link.token)).rejects.toThrow('Link not found.');
    const [summary] = await service.listShareLinks(ALICE, file.id);
    expect(summary?.status).toBe('revoked');

    await service.deleteShareLink(ALICE, link.id);
    expect(await service.listShareLinks(ALICE, file.id)).toEqual([]);
  });

  it('stops working once it expires', async () => {
    const { drive, service, clock } = harness();
    const file = await uploadFile(drive, ALICE);
    const link = await service.createShareLink(ALICE, file.id, { expiresAt: LATER });
    expect(shareStatus(link, NOW)).toBe('active');

    await expect(service.openShare(link.token)).resolves.toMatchObject({ shareId: link.id });

    clock.set('2026-08-19T10:00:00.000Z');
    await expect(service.openShare(link.token)).rejects.toThrow('Link not found.');
    const [summary] = await service.listShareLinks(ALICE, file.id);
    expect(summary?.status).toBe('expired');
  });

  it('goes dark while the item (or a folder above it) is in the trash, and returns on restore', async () => {
    const { drive, service } = harness();
    const folder = await drive.createFolder(ALICE, null, 'Reports');
    const file = await uploadFile(drive, ALICE, folder.id, 'q3.pdf');
    const link = await service.createShareLink(ALICE, file.id);

    await drive.trash(ALICE, folder.id);
    await expect(service.openShare(link.token)).rejects.toThrow('Link not found.');

    await drive.restore(ALICE, folder.id);
    await expect(service.openShare(link.token)).resolves.toMatchObject({
      root: { name: 'q3.pdf' },
    });
  });

  it('is deleted along with the node it points at', async () => {
    const { drive, service, deps } = harness();
    const folder = await drive.createFolder(ALICE, null, 'Reports');
    const file = await uploadFile(drive, ALICE, folder.id, 'q3.pdf');
    const folderLink = await service.createShareLink(ALICE, folder.id);
    const fileLink = await service.createShareLink(ALICE, file.id);

    await drive.trash(ALICE, folder.id);
    await drive.deleteForever(ALICE, folder.id);

    expect(await deps.shares.get(folderLink.id)).toBeNull();
    expect(await deps.shares.get(fileLink.id)).toBeNull();
    expect(await service.listShareLinks(ALICE)).toEqual([]);
  });

  it('an unknown token is indistinguishable from a revoked one', async () => {
    const { service } = harness();
    await expect(service.openShare('shr_madeup')).rejects.toThrow('Link not found.');
    await expect(service.openShare('')).rejects.toThrow('Link not found.');
  });
});
