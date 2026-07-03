import { describe, it, expect, beforeEach } from 'vitest';
import { createIdentityDirectory, type IdentityDirectory } from '../../src/index';
import { verificationTxtRecord } from '../../src/domain/domain-registration';
import type { Actor } from '../../src/application/identity-service';
import { PermissionDeniedError, ConflictError } from '@email-platform/domain-core';

const superAdmin: Actor = { userId: 'root', roles: ['super_admin'] };
const plainUser: Actor = { userId: 'joe', roles: ['user'] };

describe('identity-directory / user + OU management', () => {
  let dir: IdentityDirectory;
  beforeEach(() => {
    dir = createIdentityDirectory();
  });

  it('lets a super-admin create users and rejects duplicates', async () => {
    const u = await dir.service.createUser(superAdmin, {
      email: 'jane@acme.com',
      displayName: 'Jane',
      roles: ['user'],
    });
    expect(u.status).toBe('active');
    await expect(
      dir.service.createUser(superAdmin, { email: 'jane@acme.com', displayName: 'J2', roles: [] }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('enforces least privilege: a plain user cannot create users (SYS-ADM-002)', async () => {
    await expect(
      dir.service.createUser(plainUser, { email: 'x@acme.com', displayName: 'X', roles: [] }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('builds an OU tree and prevents cycles (SYS-FND-003)', async () => {
    const root = await dir.service.createOrgUnit(superAdmin, { name: 'Root' });
    const child = await dir.service.createOrgUnit(superAdmin, { name: 'Sales', parentId: root.id });
    await expect(dir.service.moveOrgUnit(superAdmin, root.id, child.id)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });
});

describe('identity-directory / domain verification (SYS-FND-001)', () => {
  it('moves a domain from pending to verified once the TXT record is published', async () => {
    const dir = createIdentityDirectory();
    const reg = await dir.service.startDomainVerification(superAdmin, 'acme.com');
    expect(reg.status).toBe('pending');

    // not yet published
    expect((await dir.service.checkDomainVerification(superAdmin, 'acme.com')).status).toBe(
      'pending',
    );

    const txt = verificationTxtRecord(reg);
    dir.dns.publishTxt(txt.name, txt.value);
    const verified = await dir.service.checkDomainVerification(superAdmin, 'acme.com');
    expect(verified.status).toBe('verified');
    expect(verified.verifiedAt).not.toBeNull();
  });

  it('is idempotent: re-registering keeps the same token + DKIM key (no rotation)', async () => {
    const dir = createIdentityDirectory();
    const first = await dir.service.startDomainVerification(superAdmin, 'oxium.org');
    const second = await dir.service.startDomainVerification(superAdmin, 'oxium.org');
    expect(second.token).toBe(first.token);
    expect(second.dkim.publicKey).toBe(first.dkim.publicKey);
    expect(second.dkim.privateKey).toBe(first.dkim.privateKey);
  });
});
