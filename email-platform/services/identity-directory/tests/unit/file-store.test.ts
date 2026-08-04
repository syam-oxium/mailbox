import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createIdentityDirectory,
  fileOrganizationAdapters,
  FileDomainRepository,
  FileOrganizationRepository,
  FileOrgDocumentBlobStore,
} from '../../src/index';
import type { DomainRegistration } from '../../src/domain/domain-registration';
import { DEFAULT_ORGANIZATION_ID, type Organization } from '../../src/domain/organization';
import { asId } from '@email-platform/domain-core';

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

describe('FileOrganizationRepository (keyed organisations store + legacy profile migration)', () => {
  let path: string;
  let legacyPath: string;

  beforeEach(() => {
    const seq = expect.getState().currentTestName?.replace(/\W+/g, '_') ?? 'x';
    path = join(tmpdir(), `orgs_${seq}.json`);
    legacyPath = join(tmpdir(), `orgprof_${seq}.json`);
  });
  afterEach(async () => {
    await fs.rm(path, { force: true });
    await fs.rm(legacyPath, { force: true });
  });

  const org = (id: string, name: string): Organization => ({
    id: asId<'OrganizationId'>(id),
    name,
    website: '',
    documents: [],
    signatureTemplate: '',
    welcomeEnabled: true,
    welcomeSubject: '',
    welcomeTemplate: '',
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  it('absent files read as an empty store (fresh install)', async () => {
    const store = new FileOrganizationRepository(path, legacyPath);
    expect(await store.all()).toEqual([]);
    expect(await store.get(DEFAULT_ORGANIZATION_ID)).toBeNull();
  });

  it('persists and reads back organisations (round-trip across a fresh instance)', async () => {
    const store = new FileOrganizationRepository(path);
    const acme: Organization = {
      ...org(DEFAULT_ORGANIZATION_ID, 'Acme'),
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
    await store.save(acme);
    await store.save(org('org-globex', 'Globex'));

    // A separate instance (separate process) sees the writes via mtime-aware reload.
    const other = new FileOrganizationRepository(path);
    expect(await other.get(DEFAULT_ORGANIZATION_ID)).toEqual(acme);
    expect((await other.all()).map((o) => o.name).sort()).toEqual(['Acme', 'Globex']);
  });

  it('serves a legacy single-profile file as the default organisation (pre-multi-org data)', async () => {
    await fs.writeFile(
      legacyPath,
      JSON.stringify({ name: 'Legacy Inc', signatureTemplate: '<p>{{name}}</p>' }),
      { mode: 0o600 },
    );
    const store = new FileOrganizationRepository(path, legacyPath);

    const migrated = await store.get(DEFAULT_ORGANIZATION_ID);
    expect(migrated).not.toBeNull();
    // Partial legacy objects merge over the defaults; the file's mtime stands in for createdAt.
    expect(migrated).toMatchObject({
      id: DEFAULT_ORGANIZATION_ID,
      name: 'Legacy Inc',
      website: '',
      documents: [],
      signatureTemplate: '<p>{{name}}</p>',
    });
    expect(migrated!.createdAt).not.toBe('');
    expect((await store.all()).map((o) => o.name)).toEqual(['Legacy Inc']);
  });

  it('a saved default organisation supersedes the legacy profile', async () => {
    await fs.writeFile(legacyPath, JSON.stringify({ name: 'Legacy Inc' }), { mode: 0o600 });
    const store = new FileOrganizationRepository(path, legacyPath);
    await store.save(org(DEFAULT_ORGANIZATION_ID, 'Renamed'));

    expect((await store.get(DEFAULT_ORGANIZATION_ID))!.name).toBe('Renamed');
    expect((await store.all()).map((o) => o.name)).toEqual(['Renamed']);
    // The legacy file itself is never rewritten.
    expect(JSON.parse(await fs.readFile(legacyPath, 'utf8'))).toEqual({ name: 'Legacy Inc' });
  });

  it('remove deletes a stored organisation (persisted across instances)', async () => {
    const store = new FileOrganizationRepository(path);
    await store.save(org('org-globex', 'Globex'));
    await store.save(org(DEFAULT_ORGANIZATION_ID, 'Acme'));
    await store.remove(asId<'OrganizationId'>('org-globex'));

    const other = new FileOrganizationRepository(path);
    expect((await other.all()).map((o) => o.name)).toEqual(['Acme']);
    expect(await other.get(asId<'OrganizationId'>('org-globex'))).toBeNull();
  });

  it('legacy content coexists with newly created organisations until the default is saved', async () => {
    await fs.writeFile(legacyPath, JSON.stringify({ name: 'Legacy Inc' }), { mode: 0o600 });
    const store = new FileOrganizationRepository(path, legacyPath);
    await store.save(org('org-globex', 'Globex'));

    expect((await store.all()).map((o) => o.name)).toEqual(['Legacy Inc', 'Globex']);
    expect((await store.get(DEFAULT_ORGANIZATION_ID))!.name).toBe('Legacy Inc');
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

describe('FileOrgDocumentBlobStore (hostile ids never escape the store directory)', () => {
  let dir: string;

  beforeEach(() => {
    const seq = expect.getState().currentTestName?.replace(/\W+/g, '_') ?? 'x';
    dir = join(tmpdir(), `orgdocs_guard_${seq}`);
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('rejects path-escaping and empty ids on every operation', async () => {
    const store = new FileOrgDocumentBlobStore(dir);
    for (const bad of ['../escape', 'a/b', 'a\\b', '..', '.', '']) {
      await expect(store.get(bad)).rejects.toThrow(/Invalid document id/);
      await expect(store.delete(bad)).rejects.toThrow(/Invalid document id/);
      await expect(store.put(bad, new Uint8Array([1]))).rejects.toThrow(/Invalid document id/);
    }
  });
});

describe('IdentityService over file adapters (legacy single-profile carry-forward)', () => {
  const superAdmin = { userId: 'root', roles: ['super_admin' as const] };
  let dir: string;

  beforeEach(() => {
    const seq = expect.getState().currentTestName?.replace(/\W+/g, '_') ?? 'x';
    dir = join(tmpdir(), `orgsvc_${seq}`);
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('the first admin edit after upgrading preserves the legacy signature + documents', async () => {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      join(dir, 'org-profile.json'),
      JSON.stringify({
        name: 'Legacy Inc',
        website: 'https://legacy.example',
        signatureTemplate: '<p>Best, {{name}}</p>',
        documents: [
          {
            id: 'doc-1',
            filename: 'cert.pdf',
            contentType: 'application/pdf',
            sizeBytes: 3,
            uploadedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
      { mode: 0o600 },
    );

    const platform = createIdentityDirectory(fileOrganizationAdapters(dir));
    // A rename-only edit must carry the legacy template + documents into the new store.
    const updated = await platform.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, {
      name: 'Renamed Inc',
    });
    expect(updated.signatureTemplate).toBe('<p>Best, {{name}}</p>');
    expect(updated.documents.map((d) => d.id)).toEqual(['doc-1']);

    // A fresh composition (separate process) reads the SAVED default, which supersedes legacy.
    const again = createIdentityDirectory(fileOrganizationAdapters(dir));
    const read = await again.service.getOrganization();
    expect(read.name).toBe('Renamed Inc');
    expect(read.signatureTemplate).toBe('<p>Best, {{name}}</p>');
    expect(read.documents).toHaveLength(1);

    // The legacy file itself is never rewritten.
    const legacy = JSON.parse(await fs.readFile(join(dir, 'org-profile.json'), 'utf8'));
    expect(legacy.name).toBe('Legacy Inc');
  });
});
