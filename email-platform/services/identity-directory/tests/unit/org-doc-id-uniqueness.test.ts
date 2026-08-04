import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createIdentityDirectory,
  fileOrganizationAdapters,
  DEFAULT_ORGANIZATION_ID,
  type IdentityDirectory,
} from '../../src/index';
import type { Actor } from '../../src/application/identity-service';

const superAdmin: Actor = { userId: 'root', roles: ['super_admin'] };

const bytesOf = (s: string): Uint8Array => new TextEncoder().encode(s);
const strOf = (b: Uint8Array): string => new TextDecoder().decode(b);

const dataDirs: string[] = [];
async function tmpDataDir(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'org-doc-ids-'));
  dataDirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(
    dataDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true }).catch(() => {})),
  );
});

/**
 * The production composition (apps/admin-console/lib/platform.ts): file-backed organisation +
 * document-blob adapters over a shared data dir, everything else default. Rebuilt per call to
 * model a PROCESS RESTART — the stores reload from disk while all in-memory state starts fresh.
 * Doc ids must stay unique across boots: a restart-resetting counter (the old SequentialIds
 * wiring) re-issued `doc-1` and silently overwrote an existing document's blob at
 * `/data/org-docs/doc-1`, leaving the older metadata pointing at the wrong bytes.
 */
function bootIdentity(dataDir: string): IdentityDirectory {
  return createIdentityDirectory(fileOrganizationAdapters(dataDir));
}

describe('identity-directory / durable org-document id uniqueness across restarts', () => {
  it('does NOT overwrite an older document after a restart', async () => {
    const dataDir = await tmpDataDir();

    // Boot 1: upload the company certificate.
    const dir1 = bootIdentity(dataDir);
    const first = await dir1.service.addOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, {
      filename: 'certificate.pdf',
      contentType: 'application/pdf',
      bytes: bytesOf('FIRST DOCUMENT BYTES'),
    });

    // Boot 2 (restart): fresh process state, upload an UNRELATED letterhead.
    const dir2 = bootIdentity(dataDir);
    const second = await dir2.service.addOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, {
      filename: 'letterhead.png',
      contentType: 'image/png',
      bytes: bytesOf('SECOND DOCUMENT BYTES'),
    });

    // Distinct ids, and both documents survive with their own bytes (no blob overwrite).
    expect(second.id).not.toBe(first.id);
    const fetchedFirst = await dir2.service.getOrgDocument(first.id);
    expect(fetchedFirst).not.toBeNull();
    expect(fetchedFirst!.meta.filename).toBe('certificate.pdf');
    expect(strOf(fetchedFirst!.bytes)).toBe('FIRST DOCUMENT BYTES');
    const fetchedSecond = await dir2.service.getOrgDocument(second.id);
    expect(strOf(fetchedSecond!.bytes)).toBe('SECOND DOCUMENT BYTES');
    const org = await dir2.service.getOrganization();
    expect(org.documents.map((d) => d.filename).sort()).toEqual([
      'certificate.pdf',
      'letterhead.png',
    ]);
  });

  it('keeps resolving legacy sequential ids (`doc-N`) already persisted on disk', async () => {
    const dataDir = await tmpDataDir();

    // Seed a legacy document exactly as the old SequentialIds wiring persisted it: metadata in
    // organizations.json + blob at org-docs/doc-1.
    const seed = fileOrganizationAdapters(dataDir);
    const legacyDoc = {
      id: 'doc-1',
      filename: 'legacy.pdf',
      contentType: 'application/pdf',
      sizeBytes: 12,
      uploadedAt: '2026-01-01T00:00:00.000Z',
    };
    await seed.organizations.save({
      id: DEFAULT_ORGANIZATION_ID,
      name: 'Acme',
      website: '',
      documents: [legacyDoc],
      signatureTemplate: '',
      welcomeEnabled: true,
      welcomeSubject: '',
      welcomeTemplate: '',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    await seed.orgDocuments.put('doc-1', bytesOf('LEGACY BYTES'));

    // A new boot resolves the legacy id, and a fresh upload never collides with it.
    const dir = bootIdentity(dataDir);
    const legacy = await dir.service.getOrgDocument('doc-1');
    expect(strOf(legacy!.bytes)).toBe('LEGACY BYTES');
    const fresh = await dir.service.addOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, {
      filename: 'new.pdf',
      contentType: 'application/pdf',
      bytes: bytesOf('NEW BYTES'),
    });
    expect(fresh.id).not.toBe('doc-1');
    expect(strOf((await dir.service.getOrgDocument('doc-1'))!.bytes)).toBe('LEGACY BYTES');
    expect(strOf((await dir.service.getOrgDocument(fresh.id))!.bytes)).toBe('NEW BYTES');
  });
});
