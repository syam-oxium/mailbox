import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FileDriveBlobStore,
  FileDriveRepo,
  FileQuotaOverrideStore,
  StatfsDiskMonitor,
  type DriveNode,
} from '../../src/index';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'drive-test-'));
}

const NODE: DriveNode = {
  id: 'drv-1',
  orgId: 'org-default',
  ownerEmail: 'alice@acme.com',
  parentId: null,
  kind: 'file',
  name: 'plan.pdf',
  contentType: 'application/pdf',
  sizeBytes: 42,
  blobId: 'driveblob_abc',
  createdAt: '2026-08-17T10:00:00.000Z',
  updatedAt: '2026-08-17T10:00:00.000Z',
  trashedAt: null,
};

describe('FileDriveRepo', () => {
  it('round-trips nodes across instances, scopes by owner, and deletes', async () => {
    const dir = tmp();
    await new FileDriveRepo(dir).save(NODE);
    const again = new FileDriveRepo(dir);
    expect(await again.get('drv-1')).toMatchObject({ name: 'plan.pdf' });
    expect((await again.listByOwner('ALICE@acme.com')).length).toBe(1);
    expect(await again.listByOwner('nobody@x.com')).toEqual([]);
    await again.delete('drv-1');
    expect(await new FileDriveRepo(dir).get('drv-1')).toBeNull();
  });
});

describe('FileQuotaOverrideStore', () => {
  it('persists overrides across instances and clears with null', async () => {
    const dir = tmp();
    const store = new FileQuotaOverrideStore(dir);
    await store.set('org-a', 123);
    expect(await new FileQuotaOverrideStore(dir).all()).toEqual({ 'org-a': 123 });
    await store.set('org-a', null);
    expect(await new FileQuotaOverrideStore(dir).all()).toEqual({});
  });
});

describe('FileDriveBlobStore', () => {
  it('stores blob bytes with metadata and validates ids', async () => {
    const store = new FileDriveBlobStore(tmp());
    const bytes = new TextEncoder().encode('drive bytes');
    const put = await store.put(bytes, { contentType: 'text/plain', filename: 'notes.txt' });
    const got = await store.get(put.id);
    expect(got?.filename).toBe('notes.txt');
    expect(got?.bytes.byteLength).toBe(bytes.byteLength);
    expect(await store.get('../etc/passwd')).toBeNull();
    await store.delete(put.id);
    expect(await store.get(put.id)).toBeNull();
  });
});

describe('StatfsDiskMonitor', () => {
  it('reports free bytes for an existing path and for a not-yet-created child', async () => {
    const dir = tmp();
    const direct = await new StatfsDiskMonitor(dir).freeBytes();
    expect(direct).toBeGreaterThan(0);
    const nested = await new StatfsDiskMonitor(join(dir, 'not', 'yet', 'created')).freeBytes();
    expect(nested).toBeGreaterThan(0);
  });
});
