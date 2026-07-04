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

  it('forces a password change on the first login of an admin-provisioned user', async () => {
    const u = await dir.service.createUser(superAdmin, {
      email: 'newhire@acme.com',
      displayName: 'New Hire',
      roles: ['user'],
    });
    expect(u.mustChangePassword).toBe(true);
  });

  it('lets an admin reset the forced-change flag and a user clear it after changing password', async () => {
    const u = await dir.service.createUser(superAdmin, {
      email: 'reset-me@acme.com',
      displayName: 'Reset Me',
      roles: ['user'],
    });

    // User completes their forced change → flag clears.
    const cleared = await dir.service.completePasswordChange(u.id);
    expect(cleared.mustChangePassword).toBe(false);

    // Admin reset re-arms the flag.
    const rearmed = await dir.service.setMustChangePassword(superAdmin, u.id, true);
    expect(rearmed.mustChangePassword).toBe(true);
  });

  it('enforces least privilege: a plain user cannot force a password change (SYS-ADM-002)', async () => {
    const u = await dir.service.createUser(superAdmin, {
      email: 'target@acme.com',
      displayName: 'Target',
      roles: ['user'],
    });
    await expect(dir.service.setMustChangePassword(plainUser, u.id, true)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });

  it('builds an OU tree and prevents cycles (SYS-FND-003)', async () => {
    const root = await dir.service.createOrgUnit(superAdmin, { name: 'Root' });
    const child = await dir.service.createOrgUnit(superAdmin, { name: 'Sales', parentId: root.id });
    await expect(dir.service.moveOrgUnit(superAdmin, root.id, child.id)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('sets a trimmed designation when provided', async () => {
    const u = await dir.service.createUser(superAdmin, {
      email: 'lead@acme.com',
      displayName: 'Lead',
      roles: ['user'],
      designation: '  Head of Support  ',
    });
    expect(u.designation).toBe('Head of Support');
  });

  it('omits the designation field entirely when absent or blank', async () => {
    const noneGiven = await dir.service.createUser(superAdmin, {
      email: 'a@acme.com',
      displayName: 'A',
      roles: ['user'],
    });
    expect('designation' in noneGiven).toBe(false);

    const blank = await dir.service.createUser(superAdmin, {
      email: 'b@acme.com',
      displayName: 'B',
      roles: ['user'],
      designation: '   ',
    });
    expect('designation' in blank).toBe(false);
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

describe('identity-directory / DNS provider detection', () => {
  it('enforces least privilege: a plain user cannot detect providers', async () => {
    const dir = createIdentityDirectory();
    await expect(
      dir.service.detectDnsProvider(plainUser, 'threadmail.space'),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('matches the NS-suffix table when Domain Connect is not offered', async () => {
    const dir = createIdentityDirectory();
    dir.dns.publishNs('threadmail.space', ['ns37.domaincontrol.com', 'ns38.domaincontrol.com']);

    const result = await dir.service.detectDnsProvider(superAdmin, 'threadmail.space');
    expect(result.nsHosts).toEqual(['ns37.domaincontrol.com', 'ns38.domaincontrol.com']);
    expect(result.provider?.id).toBe('godaddy');
    expect(result.provider?.displayName).toBe('GoDaddy');
    expect(result.domainConnect).toBeNull();
  });

  it('Domain Connect settings take precedence for display name + control-panel deep link', async () => {
    const dir = createIdentityDirectory();
    dir.dns.publishNs('threadmail.space', ['ns37.domaincontrol.com', 'ns38.domaincontrol.com']);
    dir.domainConnect.setSettings('threadmail.space', {
      providerId: 'godaddy.com',
      providerName: 'GoDaddy Inc.',
      urlAPI: 'https://api.domainconnect.gd.domaincontrol.com',
      urlControlPanel: 'https://dcc.godaddy.com/control/threadmail.space/dns',
    });

    const result = await dir.service.detectDnsProvider(superAdmin, 'threadmail.space');
    expect(result.provider?.id).toBe('godaddy');
    expect(result.provider?.displayName).toBe('GoDaddy Inc.');
    expect(result.provider?.dnsManagementUrl('threadmail.space')).toBe(
      'https://dcc.godaddy.com/control/threadmail.space/dns',
    );
    expect(result.provider?.supportsDomainConnect).toBe(true);
    expect(result.domainConnect?.providerId).toBe('godaddy.com');
  });

  it('surfaces Domain Connect settings even when the NS table has no match', async () => {
    const dir = createIdentityDirectory();
    dir.dns.publishNs('acme.com', ['ns1.obscure-dns.example']);
    dir.domainConnect.setSettings('acme.com', {
      providerId: 'obscure-dns.example',
      urlAPI: 'https://api.obscure-dns.example',
    });

    const result = await dir.service.detectDnsProvider(superAdmin, 'acme.com');
    expect(result.provider?.id).toBe('obscure-dns.example');
    expect(result.provider?.displayName).toBe('obscure-dns.example');
    expect(result.provider?.supportsDomainConnect).toBe(true);
  });

  it('returns an empty result when nothing is discoverable', async () => {
    const dir = createIdentityDirectory();
    const result = await dir.service.detectDnsProvider(superAdmin, 'acme.com');
    expect(result).toEqual({ provider: null, domainConnect: null, nsHosts: [] });
  });
});
