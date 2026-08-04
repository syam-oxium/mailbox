import { describe, it, expect, beforeEach } from 'vitest';
import {
  createIdentityDirectory,
  DEFAULT_ORGANIZATION_ID,
  InMemoryOrganizationRepository,
  InMemoryOrgDocumentBlobStore,
  type IdentityDirectory,
} from '../../src/index';
import type { Actor } from '../../src/application/identity-service';
import {
  ConflictError,
  NotFoundError,
  PermissionDeniedError,
  ValidationError,
} from '@email-platform/domain-core';
import { asId } from '@email-platform/domain-core';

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

  it('reads a default (empty) organisation before anything is set', async () => {
    const org = await dir.service.getOrganization();
    expect(org).toEqual({
      id: DEFAULT_ORGANIZATION_ID,
      name: '',
      website: '',
      documents: [],
      signatureTemplate: '',
      welcomeEnabled: true,
      welcomeSubject: '',
      welcomeTemplate: '',
      createdAt: '',
    });
  });

  it('welcome settings have their own write path and survive profile edits', async () => {
    await dir.service.updateWelcomeSettings(superAdmin, DEFAULT_ORGANIZATION_ID, {
      welcomeEnabled: false,
      welcomeSubject: 'Hello {{name}}',
      welcomeTemplate: '<p>Custom body</p>',
    });
    // A later details edit must NOT wipe the welcome settings…
    const renamed = await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, {
      name: 'Acme Corp',
      signatureTemplate: '<p>{{email}}</p>',
    });
    expect(renamed.welcomeEnabled).toBe(false);
    expect(renamed.welcomeSubject).toBe('Hello {{name}}');
    expect(renamed.welcomeTemplate).toBe('<p>Custom body</p>');
    // …and a welcome save leaves the profile alone (name, signature, documents untouched).
    const saved = await dir.service.updateWelcomeSettings(superAdmin, DEFAULT_ORGANIZATION_ID, {
      welcomeEnabled: true,
      welcomeSubject: '',
      welcomeTemplate: '',
    });
    expect(saved.name).toBe('Acme Corp');
    expect(saved.signatureTemplate).toBe('<p>{{email}}</p>');
  });

  it('welcome settings save on an UNNAMED organisation (fresh install, before any profile edit)', async () => {
    const saved = await dir.service.updateWelcomeSettings(superAdmin, DEFAULT_ORGANIZATION_ID, {
      welcomeEnabled: false,
      welcomeSubject: '',
      welcomeTemplate: '',
    });
    expect(saved.name).toBe('');
    expect(saved.welcomeEnabled).toBe(false);
    expect((await dir.service.getOrganization()).welcomeEnabled).toBe(false);
  });

  it('enforces least privilege on welcome settings', async () => {
    await expect(
      dir.service.updateWelcomeSettings(plainUser, DEFAULT_ORGANIZATION_ID, {
        welcomeEnabled: false,
        welcomeSubject: '',
        welcomeTemplate: '',
      }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('organisations stored before the welcome fields existed read back with defaults', async () => {
    // Simulate a record persisted by the previous release (no welcome fields on disk).
    const legacyShaped = {
      id: DEFAULT_ORGANIZATION_ID,
      name: 'Acme',
      website: '',
      documents: [],
      signatureTemplate: '',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    await dir.deps.organizations.save(legacyShaped as never);
    const read = await dir.service.getOrganization();
    expect(read.welcomeEnabled).toBe(true);
    expect(read.welcomeSubject).toBe('');
    expect(read.welcomeTemplate).toBe('');
    expect((await dir.service.listOrganizations())[0]!.welcomeEnabled).toBe(true);
    expect((await dir.service.organizationForDomain('anything.example')).welcomeEnabled).toBe(true);
  });

  it('persists a signatureTemplate without wiping name/website (read-modify-write)', async () => {
    await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, {
      name: 'Acme',
      website: 'acme.com',
    });
    const withTemplate = await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, {
      name: 'Acme',
      website: 'acme.com',
      signatureTemplate: '<p>{{name}} — {{designation}}</p>',
    });
    expect(withTemplate.signatureTemplate).toBe('<p>{{name}} — {{designation}}</p>');
    expect(withTemplate.name).toBe('Acme');
    expect(withTemplate.website).toBe('https://acme.com');
  });

  it('leaves an existing signatureTemplate untouched when the field is omitted', async () => {
    await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, {
      name: 'Acme',
      website: 'acme.com',
      signatureTemplate: '<p>{{email}}</p>',
    });
    // A later name/website-only edit must NOT wipe the previously-stored template.
    const renamed = await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, {
      name: 'Acme Corp',
      website: 'acme.io',
    });
    expect(renamed.name).toBe('Acme Corp');
    expect(renamed.website).toBe('https://acme.io');
    expect(renamed.signatureTemplate).toBe('<p>{{email}}</p>');
    expect((await dir.service.getOrganization()).signatureTemplate).toBe('<p>{{email}}</p>');
  });

  it('lets a mail-policy manager set the name + normalized website', async () => {
    const updated = await dir.service.updateOrganization(delegated, DEFAULT_ORGANIZATION_ID, {
      name: '  Acme Corp  ',
      website: 'acme.com',
    });
    expect(updated.name).toBe('Acme Corp');
    expect(updated.website).toBe('https://acme.com');
    // Persisted for the next (open) read, and the first save stamps a creation time.
    const readBack = await dir.service.getOrganization();
    expect(readBack.name).toBe('Acme Corp');
    expect(readBack.createdAt).not.toBe('');
  });

  it('keeps an already-schemed website untouched and clears a blank one', async () => {
    const a = await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, {
      name: 'Acme',
      website: 'http://acme.test/path',
    });
    expect(a.website).toBe('http://acme.test/path');
    const b = await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, {
      name: 'Acme',
      website: '   ',
    });
    expect(b.website).toBe('');
  });

  it('rejects a blank organization name', async () => {
    await expect(
      dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, { name: '   ' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('enforces least privilege: a plain user cannot update the org (SYS-ADM-002)', async () => {
    await expect(
      dir.service.updateOrganization(plainUser, DEFAULT_ORGANIZATION_ID, { name: 'Hijack' }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('round-trips a document: bytes + metadata, retrievable by id', async () => {
    const doc = await dir.service.addOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, {
      filename: 'cert.pdf',
      contentType: 'application/pdf',
      bytes: bytesOf('hello-cert'),
    });
    expect(doc.filename).toBe('cert.pdf');
    expect(doc.sizeBytes).toBe(bytesOf('hello-cert').length);
    expect(doc.id).toBeTruthy();
    expect(typeof doc.uploadedAt).toBe('string');

    // Listed on the organisation.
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

  it('document ids never collide across a service restart (durable stores, fresh process)', async () => {
    const organizations = new InMemoryOrganizationRepository();
    const orgDocuments = new InMemoryOrgDocumentBlobStore();
    const first = createIdentityDirectory({ organizations, orgDocuments });
    const a = await first.service.addOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, {
      filename: 'a.txt',
      contentType: 'text/plain',
      bytes: bytesOf('first'),
    });

    // "Restart": a brand-new composition (fresh id generator state) over the SAME durable stores.
    const second = createIdentityDirectory({ organizations, orgDocuments });
    const b = await second.service.addOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, {
      filename: 'b.txt',
      contentType: 'text/plain',
      bytes: bytesOf('second'),
    });

    expect(b.id).not.toBe(a.id);
    expect(strOf((await second.service.getOrgDocument(a.id))!.bytes)).toBe('first');
    expect(strOf((await second.service.getOrgDocument(b.id))!.bytes)).toBe('second');
  });

  it('removes a document: metadata dropped and bytes gone', async () => {
    const doc = await dir.service.addOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, {
      filename: 'a.txt',
      contentType: 'text/plain',
      bytes: bytesOf('x'),
    });
    await dir.service.removeOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, doc.id);
    expect((await dir.service.getOrganization()).documents).toEqual([]);
    expect(await dir.service.getOrgDocument(doc.id)).toBeNull();
  });

  it('enforces least privilege on document writes', async () => {
    await expect(
      dir.service.addOrgDocument(plainUser, DEFAULT_ORGANIZATION_ID, {
        filename: 'a.txt',
        contentType: 'text/plain',
        bytes: bytesOf('x'),
      }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(
      dir.service.removeOrgDocument(plainUser, DEFAULT_ORGANIZATION_ID, 'doc-1'),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});

describe('identity-directory / multiple organisations', () => {
  let dir: IdentityDirectory;
  beforeEach(() => {
    dir = createIdentityDirectory();
  });

  it('creates an additional organisation and lists it after the default', async () => {
    const created = await dir.service.createOrganization(superAdmin, {
      name: '  Globex  ',
      website: 'globex.com',
    });
    expect(created.name).toBe('Globex');
    expect(created.website).toBe('https://globex.com');
    expect(created.id).not.toBe(DEFAULT_ORGANIZATION_ID);
    expect(created.createdAt).not.toBe('');
    expect(created.documents).toEqual([]);

    const all = await dir.service.listOrganizations();
    expect(all.map((o) => o.id)).toEqual([DEFAULT_ORGANIZATION_ID, created.id]);
  });

  it('the default organisation is always listed, even before its first save', async () => {
    const all = await dir.service.listOrganizations();
    expect(all).toHaveLength(1);
    expect(all[0]!.id).toBe(DEFAULT_ORGANIZATION_ID);
  });

  it('rejects a blank name and enforces least privilege on create', async () => {
    await expect(
      dir.service.createOrganization(superAdmin, { name: '   ' }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      dir.service.createOrganization(plainUser, { name: 'Shadow Org' }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('getOrganization throws NotFound for an unknown organisation id', async () => {
    await expect(
      dir.service.getOrganization(asId<'OrganizationId'>('org-nope')),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('keeps settings and documents isolated per organisation', async () => {
    const globex = await dir.service.createOrganization(superAdmin, { name: 'Globex' });
    await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, { name: 'Acme' });
    await dir.service.updateOrganization(superAdmin, globex.id, {
      name: 'Globex',
      signatureTemplate: '<p>Globex — {{name}}</p>',
    });
    const doc = await dir.service.addOrgDocument(superAdmin, globex.id, {
      filename: 'globex.pdf',
      contentType: 'application/pdf',
      bytes: bytesOf('globex-bytes'),
    });

    const acme = await dir.service.getOrganization();
    expect(acme.name).toBe('Acme');
    expect(acme.signatureTemplate).toBe('');
    expect(acme.documents).toEqual([]);

    const readGlobex = await dir.service.getOrganization(globex.id);
    expect(readGlobex.signatureTemplate).toBe('<p>Globex — {{name}}</p>');
    expect(readGlobex.documents.map((d) => d.id)).toEqual([doc.id]);

    // getOrgDocument searches every organisation (webmail attaches by document id alone)…
    const fetched = await dir.service.getOrgDocument(doc.id);
    expect(strOf(fetched!.bytes)).toBe('globex-bytes');
    // …but a caller-scoped read only resolves within the OWNING organisation (tenant isolation).
    expect(await dir.service.getOrgDocument(doc.id, globex.id)).not.toBeNull();
    expect(await dir.service.getOrgDocument(doc.id, DEFAULT_ORGANIZATION_ID)).toBeNull();
  });

  it('removeOrgDocument aimed at the wrong organisation never touches the bytes', async () => {
    const globex = await dir.service.createOrganization(superAdmin, { name: 'Globex' });
    const doc = await dir.service.addOrgDocument(superAdmin, globex.id, {
      filename: 'globex.pdf',
      contentType: 'application/pdf',
      bytes: bytesOf('globex-bytes'),
    });
    // A delete addressed to the DEFAULT org with Globex's document id must be a no-op.
    await dir.service.removeOrgDocument(superAdmin, DEFAULT_ORGANIZATION_ID, doc.id);
    const fetched = await dir.service.getOrgDocument(doc.id, globex.id);
    expect(fetched).not.toBeNull();
    expect(strOf(fetched!.bytes)).toBe('globex-bytes');
  });

  it('stamps a new domain registration with its organisation', async () => {
    const globex = await dir.service.createOrganization(superAdmin, { name: 'Globex' });
    const reg = await dir.service.startDomainVerification(superAdmin, 'globex.com', globex.id);
    expect(reg.orgId).toBe(globex.id);
    // Omitted organisation ⇒ the default one.
    const other = await dir.service.startDomainVerification(superAdmin, 'acme.com');
    expect(other.orgId).toBe(DEFAULT_ORGANIZATION_ID);
  });

  it('rejects registering a domain under an unknown organisation', async () => {
    await expect(
      dir.service.startDomainVerification(superAdmin, 'x.com', asId<'OrganizationId'>('org-nope')),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('re-registering a domain never silently reassigns its organisation', async () => {
    const globex = await dir.service.createOrganization(superAdmin, { name: 'Globex' });
    const first = await dir.service.startDomainVerification(superAdmin, 'globex.com', globex.id);
    const again = await dir.service.startDomainVerification(superAdmin, 'globex.com');
    expect(again.orgId).toBe(globex.id);
    expect(again.token).toBe(first.token);
  });

  it('resolves the organisation for a domain (webmail identity path)', async () => {
    const globex = await dir.service.createOrganization(superAdmin, {
      name: 'Globex',
      website: 'globex.com',
    });
    await dir.service.startDomainVerification(superAdmin, 'globex.com', globex.id);

    const resolved = await dir.service.organizationForDomain('globex.com');
    expect(resolved.id).toBe(globex.id);
    expect(resolved.name).toBe('Globex');

    // Unregistered domains fall back to the default organisation.
    const fallback = await dir.service.organizationForDomain('elsewhere.example');
    expect(fallback.id).toBe(DEFAULT_ORGANIZATION_ID);
  });

  it('deletes an organisation along with its document blobs', async () => {
    const globex = await dir.service.createOrganization(superAdmin, { name: 'Globex' });
    const doc = await dir.service.addOrgDocument(superAdmin, globex.id, {
      filename: 'globex.pdf',
      contentType: 'application/pdf',
      bytes: bytesOf('globex-bytes'),
    });

    await dir.service.deleteOrganization(superAdmin, globex.id);

    expect((await dir.service.listOrganizations()).map((o) => o.id)).toEqual([
      DEFAULT_ORGANIZATION_ID,
    ]);
    await expect(dir.service.getOrganization(globex.id)).rejects.toBeInstanceOf(NotFoundError);
    // Metadata AND bytes are gone.
    expect(await dir.service.getOrgDocument(doc.id)).toBeNull();
    expect(await dir.deps.orgDocuments.get(doc.id)).toBeNull();
  });

  it('never deletes the default organisation', async () => {
    await expect(
      dir.service.deleteOrganization(superAdmin, DEFAULT_ORGANIZATION_ID),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('refuses to delete an organisation that still has domains assigned', async () => {
    const globex = await dir.service.createOrganization(superAdmin, { name: 'Globex' });
    await dir.service.startDomainVerification(superAdmin, 'globex.com', globex.id);
    await expect(dir.service.deleteOrganization(superAdmin, globex.id)).rejects.toBeInstanceOf(
      ConflictError,
    );
    // Once the domain is moved away, the delete goes through.
    await dir.service.assignDomainOrganization(superAdmin, 'globex.com', DEFAULT_ORGANIZATION_ID);
    await dir.service.deleteOrganization(superAdmin, globex.id);
    expect((await dir.service.listOrganizations()).map((o) => o.id)).toEqual([
      DEFAULT_ORGANIZATION_ID,
    ]);
  });

  it('delete: unknown organisation is NotFound; plain users are refused', async () => {
    await expect(
      dir.service.deleteOrganization(superAdmin, asId<'OrganizationId'>('org-nope')),
    ).rejects.toBeInstanceOf(NotFoundError);
    const globex = await dir.service.createOrganization(superAdmin, { name: 'Globex' });
    await expect(dir.service.deleteOrganization(plainUser, globex.id)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });

  it('moves a domain between organisations (webmail identity follows)', async () => {
    const globex = await dir.service.createOrganization(superAdmin, { name: 'Globex' });
    await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, { name: 'Acme' });
    await dir.service.startDomainVerification(superAdmin, 'shared.com');
    expect((await dir.service.organizationForDomain('shared.com')).name).toBe('Acme');

    const moved = await dir.service.assignDomainOrganization(superAdmin, 'shared.com', globex.id);
    expect(moved.orgId).toBe(globex.id);
    expect((await dir.service.organizationForDomain('shared.com')).name).toBe('Globex');

    // DKIM material and the verification token survive the move untouched.
    const reg = await dir.deps.domains.get('shared.com');
    expect(reg!.token).toBe(moved.token);
    expect(reg!.dkim).toEqual(moved.dkim);
  });

  it('move guards: unknown domain / unknown organisation / least privilege', async () => {
    await expect(
      dir.service.assignDomainOrganization(superAdmin, 'ghost.com', DEFAULT_ORGANIZATION_ID),
    ).rejects.toBeInstanceOf(NotFoundError);

    await dir.service.startDomainVerification(superAdmin, 'acme.com');
    await expect(
      dir.service.assignDomainOrganization(
        superAdmin,
        'acme.com',
        asId<'OrganizationId'>('org-nope'),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      dir.service.assignDomainOrganization(plainUser, 'acme.com', DEFAULT_ORGANIZATION_ID),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('a pre-multi-org registration (no orgId) resolves to the default organisation', async () => {
    await dir.deps.domains.save({
      domain: 'legacy.com',
      token: 't',
      status: 'verified',
      verifiedAt: null,
      dkim: { selector: 's1', publicKey: 'PUB', privateKey: 'PRIV' },
    });
    await dir.service.updateOrganization(superAdmin, DEFAULT_ORGANIZATION_ID, { name: 'Acme' });
    const resolved = await dir.service.organizationForDomain('legacy.com');
    expect(resolved.id).toBe(DEFAULT_ORGANIZATION_ID);
    expect(resolved.name).toBe('Acme');
  });
});
