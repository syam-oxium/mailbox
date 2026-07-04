import { describe, it, expect, beforeEach } from 'vitest';
import { createIdentityDirectory, type IdentityDirectory } from '../../src/index';
import type { Actor } from '../../src/application/identity-service';
import { PermissionDeniedError, ValidationError } from '@email-platform/domain-core';

const superAdmin: Actor = { userId: 'root', roles: ['super_admin'] };
const delegated: Actor = { userId: 'ops', roles: ['delegated_admin'] };
const plainUser: Actor = { userId: 'joe', roles: ['user'] };

const bytesOf = (s: string): Uint8Array => new TextEncoder().encode(s);
const strOf = (b: Uint8Array): string => new TextDecoder().decode(b);

describe('identity-directory / organization profile', () => {
  let dir: IdentityDirectory;
  beforeEach(() => {
    dir = createIdentityDirectory();
  });

  it('reads a default (empty) profile before anything is set', async () => {
    const org = await dir.service.getOrganization();
    expect(org).toEqual({ name: '', website: '', documents: [], signatureTemplate: '' });
  });

  it('persists a signatureTemplate without wiping name/website (read-modify-write)', async () => {
    await dir.service.updateOrganization(superAdmin, { name: 'Acme', website: 'acme.com' });
    const withTemplate = await dir.service.updateOrganization(superAdmin, {
      name: 'Acme',
      website: 'acme.com',
      signatureTemplate: '<p>{{name}} — {{designation}}</p>',
    });
    expect(withTemplate.signatureTemplate).toBe('<p>{{name}} — {{designation}}</p>');
    expect(withTemplate.name).toBe('Acme');
    expect(withTemplate.website).toBe('https://acme.com');
  });

  it('leaves an existing signatureTemplate untouched when the field is omitted', async () => {
    await dir.service.updateOrganization(superAdmin, {
      name: 'Acme',
      website: 'acme.com',
      signatureTemplate: '<p>{{email}}</p>',
    });
    // A later name/website-only edit must NOT wipe the previously-stored template.
    const renamed = await dir.service.updateOrganization(superAdmin, {
      name: 'Acme Corp',
      website: 'acme.io',
    });
    expect(renamed.name).toBe('Acme Corp');
    expect(renamed.website).toBe('https://acme.io');
    expect(renamed.signatureTemplate).toBe('<p>{{email}}</p>');
    expect((await dir.service.getOrganization()).signatureTemplate).toBe('<p>{{email}}</p>');
  });

  it('lets a mail-policy manager set the name + normalized website', async () => {
    const updated = await dir.service.updateOrganization(delegated, {
      name: '  Acme Corp  ',
      website: 'acme.com',
    });
    expect(updated.name).toBe('Acme Corp');
    expect(updated.website).toBe('https://acme.com');
    // Persisted for the next (open) read.
    expect((await dir.service.getOrganization()).name).toBe('Acme Corp');
  });

  it('keeps an already-schemed website untouched and clears a blank one', async () => {
    const a = await dir.service.updateOrganization(superAdmin, {
      name: 'Acme',
      website: 'http://acme.test/path',
    });
    expect(a.website).toBe('http://acme.test/path');
    const b = await dir.service.updateOrganization(superAdmin, { name: 'Acme', website: '   ' });
    expect(b.website).toBe('');
  });

  it('rejects a blank organization name', async () => {
    await expect(
      dir.service.updateOrganization(superAdmin, { name: '   ' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('enforces least privilege: a plain user cannot update the org (SYS-ADM-002)', async () => {
    await expect(
      dir.service.updateOrganization(plainUser, { name: 'Hijack' }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('round-trips a document: bytes + metadata, retrievable by id', async () => {
    const doc = await dir.service.addOrgDocument(superAdmin, {
      filename: 'cert.pdf',
      contentType: 'application/pdf',
      bytes: bytesOf('hello-cert'),
    });
    expect(doc.filename).toBe('cert.pdf');
    expect(doc.sizeBytes).toBe(bytesOf('hello-cert').length);
    expect(doc.id).toBeTruthy();
    expect(typeof doc.uploadedAt).toBe('string');

    // Listed on the profile.
    const org = await dir.service.getOrganization();
    expect(org.documents.map((d) => d.id)).toContain(doc.id);

    // Fetchable with its bytes.
    const fetched = await dir.service.getOrgDocument(doc.id);
    expect(fetched).not.toBeNull();
    expect(fetched!.meta.id).toBe(doc.id);
    expect(strOf(fetched!.bytes)).toBe('hello-cert');
  });

  it('getOrgDocument returns null for an unknown id (open read)', async () => {
    expect(await dir.service.getOrgDocument('doc-nope')).toBeNull();
  });

  it('removes a document: metadata dropped and bytes gone', async () => {
    const doc = await dir.service.addOrgDocument(superAdmin, {
      filename: 'a.txt',
      contentType: 'text/plain',
      bytes: bytesOf('x'),
    });
    await dir.service.removeOrgDocument(superAdmin, doc.id);
    expect((await dir.service.getOrganization()).documents).toEqual([]);
    expect(await dir.service.getOrgDocument(doc.id)).toBeNull();
  });

  it('enforces least privilege on document writes', async () => {
    await expect(
      dir.service.addOrgDocument(plainUser, {
        filename: 'a.txt',
        contentType: 'text/plain',
        bytes: bytesOf('x'),
      }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(dir.service.removeOrgDocument(plainUser, 'doc-1')).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });
});
