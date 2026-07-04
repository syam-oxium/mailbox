import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  FileDomainRepository,
  FileOrganizationRepository,
  FileOrgDocumentBlobStore,
} from '../../src/index';
import type { DomainRegistration } from '../../src/domain/domain-registration';
import type { OrganizationProfile } from '../../src/domain/organization';

const reg = (domain: string, token: string): DomainRegistration => ({
  domain,
  token,
  status: 'pending',
  verifiedAt: null,
  dkim: { selector: 'grovia', publicKey: `PUB-${token}`, privateKey: `PRIV-${token}` },
});

describe('FileDomainRepository (durable store — fail-loud on unreadable data)', () => {
  let path: string;

  beforeEach(() => {
    // Unique-per-test path without Date.now()/random (both unavailable): use the test title hash.
    const seq = expect.getState().currentTestName?.replace(/\W+/g, '_') ?? 'x';
    path = join(tmpdir(), `dstore_${seq}.json`);
  });
  afterEach(async () => {
    await fs.rm(path, { force: true });
  });

  it('absent file reads as an empty store (fresh install)', async () => {
    const store = new FileDomainRepository(path);
    expect(await store.all()).toEqual([]);
    expect(await store.get('oxium.org')).toBeNull();
  });

  it('persists and reads back a registration', async () => {
    const store = new FileDomainRepository(path);
    await store.save(reg('oxium.org', 'TOKEN1'));
    expect((await store.get('oxium.org'))?.token).toBe('TOKEN1');
  });

  it('does NOT rotate: re-saving is keyed by domain, one entry per domain', async () => {
    const store = new FileDomainRepository(path);
    await store.save(reg('oxium.org', 'TOKEN1'));
    // A fresh instance (separate process) sees the same registration via mtime-aware reload.
    const other = new FileDomainRepository(path);
    expect((await other.get('OXIUM.ORG'))?.token).toBe('TOKEN1');
    expect((await other.all()).length).toBe(1);
  });

  it('a corrupt/partial file THROWS rather than silently reporting an empty store', async () => {
    // Regression guard: a silent empty map here is exactly what let a read failure regenerate a
    // customer DKIM key. get() must surface the error so idempotency logic never sees a false "new".
    await fs.writeFile(path, '{ this is not valid json', { mode: 0o600 });
    const store = new FileDomainRepository(path);
    await expect(store.get('oxium.org')).rejects.toThrow();
    await expect(store.all()).rejects.toThrow();
  });
});

describe('FileOrganizationRepository (single-object profile store)', () => {
  let path: string;

  beforeEach(() => {
    const seq = expect.getState().currentTestName?.replace(/\W+/g, '_') ?? 'x';
    path = join(tmpdir(), `orgprof_${seq}.json`);
  });
  afterEach(async () => {
    await fs.rm(path, { force: true });
  });

  it('absent file reads as the default profile (fresh install)', async () => {
    const store = new FileOrganizationRepository(path);
    expect(await store.get()).toEqual({
      name: '',
      website: '',
      documents: [],
      signatureTemplate: '',
    });
  });

  it('persists and reads back a profile (round-trip across a fresh instance)', async () => {
    const store = new FileOrganizationRepository(path);
    const profile: OrganizationProfile = {
      name: 'Acme',
      website: 'https://acme.com',
      documents: [
        {
          id: 'doc-1',
          filename: 'cert.pdf',
          contentType: 'application/pdf',
          sizeBytes: 10,
          uploadedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      signatureTemplate: '<p>{{name}}</p>',
    };
    await store.save(profile);

    // A separate instance (separate process) sees the write via mtime-aware reload.
    const other = new FileOrganizationRepository(path);
    expect(await other.get()).toEqual(profile);
  });

  it('merges a partial on-disk object over the defaults', async () => {
    await fs.writeFile(path, JSON.stringify({ name: 'Legacy' }), { mode: 0o600 });
    const store = new FileOrganizationRepository(path);
    expect(await store.get()).toEqual({
      name: 'Legacy',
      website: '',
      documents: [],
      signatureTemplate: '',
    });
  });
});

describe('FileOrgDocumentBlobStore (per-document byte blobs)', () => {
  let dir: string;

  beforeEach(() => {
    const seq = expect.getState().currentTestName?.replace(/\W+/g, '_') ?? 'x';
    dir = join(tmpdir(), `orgdocs_${seq}`);
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('round-trips bytes by id', async () => {
    const store = new FileOrgDocumentBlobStore(dir);
    const bytes = new TextEncoder().encode('pdf-bytes-here');
    await store.put('doc-1', bytes);
    const read = await store.get('doc-1');
    expect(read).not.toBeNull();
    expect(new TextDecoder().decode(read!)).toBe('pdf-bytes-here');
  });

  it('get returns null for a missing id', async () => {
    const store = new FileOrgDocumentBlobStore(dir);
    expect(await store.get('nope')).toBeNull();
  });

  it('delete removes the blob and ignores a second (ENOENT) delete', async () => {
    const store = new FileOrgDocumentBlobStore(dir);
    await store.put('doc-1', new TextEncoder().encode('x'));
    await store.delete('doc-1');
    expect(await store.get('doc-1')).toBeNull();
    await expect(store.delete('doc-1')).resolves.toBeUndefined();
  });
});
