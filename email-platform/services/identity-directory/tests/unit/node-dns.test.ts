import { describe, it, expect } from 'vitest';
import { NodeDnsVerifier } from '../../src/adapters/outbound/node-dns';

const FULL = 'email-platform-site-verification=abc123token';

describe('NodeDnsVerifier (SYS-IDN real DNS domain verification)', () => {
  it('matches the full verification value', async () => {
    const dns = new NodeDnsVerifier(async () => [['email-platform-site-verification=abc123token']]);
    expect(await dns.hasTxtRecord('example.com', FULL)).toBe(true);
  });

  it('matches the bare token (owner published only the token)', async () => {
    const dns = new NodeDnsVerifier(async () => [['abc123token']]);
    expect(await dns.hasTxtRecord('example.com', FULL)).toBe(true);
  });

  it('joins multi-chunk TXT records before comparing', async () => {
    const dns = new NodeDnsVerifier(async () => [
      ['email-platform-site-', 'verification=abc123token'],
    ]);
    expect(await dns.hasTxtRecord('example.com', FULL)).toBe(true);
  });

  it('returns false when no record matches', async () => {
    const dns = new NodeDnsVerifier(async () => [['v=spf1 include:_spf.example.com ~all']]);
    expect(await dns.hasTxtRecord('example.com', FULL)).toBe(false);
  });

  it('returns false when the lookup fails (NXDOMAIN / no records / network)', async () => {
    const dns = new NodeDnsVerifier(async () => {
      throw Object.assign(new Error('queryTxt ENOTFOUND example.com'), { code: 'ENOTFOUND' });
    });
    expect(await dns.hasTxtRecord('example.com', FULL)).toBe(false);
  });
});
