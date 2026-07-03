import { describe, it, expect } from 'vitest';
import { generateDkimKeyPair, dkimRecord, signMessage, verifyMessage, bodyHash } from './dkim';

describe('crypto/dkim', () => {
  it('generates a key pair and round-trips a signature', () => {
    const kp = generateDkimKeyPair(2048);
    const canonical = 'from:a@acme.com\r\nsubject:hi\r\n';
    const sig = signMessage(kp.privateKeyPem, canonical);
    expect(verifyMessage(kp.publicKeyPem, canonical, sig)).toBe(true);
    expect(verifyMessage(kp.dnsPublicKey, canonical, sig)).toBe(true);
    expect(verifyMessage(kp.publicKeyPem, canonical + 'tampered', sig)).toBe(false);
  });

  it('produces a valid DKIM DNS record', () => {
    const kp = generateDkimKeyPair(2048);
    const rec = dkimRecord('s1', 'acme.com', kp.dnsPublicKey);
    expect(rec.name).toBe('s1._domainkey.acme.com');
    expect(rec.value).toMatch(/^v=DKIM1; k=rsa; p=/);
  });

  it('computes a stable body hash', () => {
    expect(bodyHash('hello')).toBe(bodyHash('hello'));
  });
});
