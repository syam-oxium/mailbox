import { describe, it, expect } from 'vitest';
import {
  createIdentityDirectory,
  requiredDnsRecords,
  gradeTxt,
  gradeMx,
  spfValue,
  dkimValue,
  dmarcValue,
  DEFAULT_MAIL_DNS_CONFIG,
  NodeDkimKeyGenerator,
  type RequiredDnsRecord,
} from '../../src/index';
import type { Actor } from '../../src/application/identity-service';

const admin: Actor = { userId: 'root', roles: ['super_admin'] };

const INPUTS = {
  domain: 'acme.com',
  verificationToken: 'tok123',
  dkimSelector: 'grovia',
  dkimPublicKey: 'PUBKEYBASE64',
};

describe('requiredDnsRecords (deliverability record set)', () => {
  const records = requiredDnsRecords(INPUTS, DEFAULT_MAIL_DNS_CONFIG);

  it('issues verification + MX + SPF + DKIM + DMARC', () => {
    expect(records.map((r) => r.kind)).toEqual([
      'verification',
      'mx',
      'mx',
      'spf',
      'dkim',
      'dmarc',
    ]);
  });

  it('places records at the correct hosts', () => {
    const find = (kind: RequiredDnsRecord['kind']) => records.find((r) => r.kind === kind);
    expect(find('verification')?.fqdn).toBe('acme.com');
    expect(find('spf')?.fqdn).toBe('acme.com');
    expect(find('dkim')?.fqdn).toBe('grovia._domainkey.acme.com');
    expect(find('dmarc')?.fqdn).toBe('_dmarc.acme.com');
    expect(find('dkim')?.value).toBe('v=DKIM1; k=rsa; p=PUBKEYBASE64');
  });

  it('MX records carry a preference', () => {
    const mx = records.filter((r) => r.kind === 'mx');
    expect(mx.map((r) => r.priority)).toEqual([10, 20]);
  });
});

describe('grading', () => {
  const record = (kind: RequiredDnsRecord['kind'], value: string): RequiredDnsRecord => ({
    kind,
    type: 'TXT',
    host: '@',
    fqdn: 'acme.com',
    value,
    purpose: '',
  });

  it('SPF: verified only when the mechanism is present', () => {
    const spf = record('spf', spfValue('include:_spf.groviamail.com'));
    expect(gradeTxt(spf, [])).toBe('not_propagated');
    expect(gradeTxt(spf, ['v=spf1 include:mailgun.org ~all'])).toBe('mismatch');
    expect(gradeTxt(spf, ['v=spf1 include:_spf.groviamail.com ~all'])).toBe('verified');
  });

  it('DKIM: verified when the p= key matches, ignoring whitespace/chunking', () => {
    const dkim = record('dkim', dkimValue('AAAB123'));
    expect(gradeTxt(dkim, [])).toBe('not_propagated');
    expect(gradeTxt(dkim, ['v=DKIM1; k=rsa; p=WRONGKEY'])).toBe('mismatch');
    expect(gradeTxt(dkim, ['v=DKIM1; k=rsa; p=AA AB123'])).toBe('verified');
  });

  it('DMARC: verified only for OUR issued record — foreign or duplicate records are not verified', () => {
    const dmarc = record('dmarc', dmarcValue('quarantine', 'dmarc@acme.com'));
    // Nothing published yet.
    expect(gradeTxt(dmarc, [])).toBe('not_propagated');
    // A foreign/left-over DMARC pointing rua elsewhere must NOT read as verified.
    expect(
      gradeTxt(dmarc, ['v=DMARC1; p=quarantine; rua=mailto:dmarc_rua@onsecureserver.net']),
    ).toBe('mismatch');
    // Two DMARC records (RFC 7489 §6.6.3) ⇒ receivers ignore the policy ⇒ never verified.
    expect(
      gradeTxt(dmarc, [
        'v=DMARC1; p=none',
        'v=DMARC1; p=quarantine; rua=mailto:dmarc@acme.com; fo=1',
      ]),
    ).toBe('mismatch');
    // The exact record we issued (tag order / whitespace insensitive) is verified.
    expect(gradeTxt(dmarc, ['v=DMARC1;  p=quarantine;  rua=mailto:dmarc@acme.com;  fo=1'])).toBe(
      'verified',
    );
  });

  it('MX: verified when an exchange matches (case/trailing-dot insensitive)', () => {
    expect(gradeMx('mx1.groviamail.com', [])).toBe('not_propagated');
    expect(gradeMx('mx1.groviamail.com', [{ exchange: 'aspmx.l.google.com', priority: 1 }])).toBe(
      'mismatch',
    );
    expect(gradeMx('mx1.groviamail.com', [{ exchange: 'MX1.groviamail.com.', priority: 10 }])).toBe(
      'verified',
    );
  });
});

describe('service.checkDnsRecords (live grade + verification flip)', () => {
  it('reports not_propagated until records are published, then verifies', async () => {
    const dir = createIdentityDirectory();
    await dir.service.startDomainVerification(admin, 'acme.com');

    const before = await dir.service.checkDnsRecords(admin, 'acme.com');
    expect(before.allVerified).toBe(false);
    expect(before.records.every((r) => r.status === 'not_propagated')).toBe(true);
    expect(before.registration.status).toBe('pending');

    // Publish exactly what the platform requires into the fake zone.
    const required = await dir.service.dnsRecords(admin, 'acme.com');
    for (const r of required) {
      if (r.type === 'MX') dir.dns.publishMx(r.fqdn, r.value, r.priority ?? 0);
      else dir.dns.publishTxt(r.fqdn, r.value);
    }

    const after = await dir.service.checkDnsRecords(admin, 'acme.com');
    expect(after.allVerified).toBe(true);
    expect(after.records.every((r) => r.status === 'verified')).toBe(true);
    expect(after.registration.status).toBe('verified');
    expect(after.registration.verifiedAt).not.toBeNull();
  });
});

describe('NodeDkimKeyGenerator (real RSA keys)', () => {
  it('generates a base64 public key and a PEM private key', async () => {
    const kp = await new NodeDkimKeyGenerator().generate('grovia');
    expect(kp.selector).toBe('grovia');
    expect(kp.publicKey).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(kp.publicKey.length).toBeGreaterThan(200);
    expect(kp.privateKey).toContain('BEGIN PRIVATE KEY');
  });
});
