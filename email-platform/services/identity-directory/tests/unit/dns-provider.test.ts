import { describe, it, expect } from 'vitest';
import { detectProviderFromNs, isParkingNs } from '../../src/domain/dns-provider';

describe('detectProviderFromNs (NS-suffix provider table)', () => {
  it('detects GoDaddy from domaincontrol.com nameservers', () => {
    const provider = detectProviderFromNs(['ns37.domaincontrol.com', 'ns38.domaincontrol.com']);
    expect(provider?.id).toBe('godaddy');
    expect(provider?.displayName).toBe('GoDaddy');
    expect(provider?.supportsDomainConnect).toBe(true);
    expect(provider?.dnsManagementUrl('threadmail.space')).toContain('godaddy.com');
    expect(provider?.dnsManagementUrl('threadmail.space')).toContain('threadmail.space');
  });

  it('detects Cloudflare from ns.cloudflare.com nameservers', () => {
    const provider = detectProviderFromNs(['amy.ns.cloudflare.com', 'rob.ns.cloudflare.com']);
    expect(provider?.id).toBe('cloudflare');
    expect(provider?.supportsDomainConnect).toBe(true);
  });

  it('detects Namecheap from registrar-servers.com nameservers', () => {
    const provider = detectProviderFromNs([
      'dns1.registrar-servers.com',
      'dns2.registrar-servers.com',
    ]);
    expect(provider?.id).toBe('namecheap');
    expect(provider?.supportsDomainConnect).toBe(false);
    expect(provider?.dnsManagementUrl('acme.com')).toContain('acme.com');
  });

  it('detects Route 53 by the awsdns- infix (per-zone hostnames)', () => {
    const provider = detectProviderFromNs(['ns-1024.awsdns-63.org', 'ns-52.awsdns-06.com']);
    expect(provider?.id).toBe('route53');
  });

  it('detects IONOS by the ui-dns. infix across TLDs', () => {
    const provider = detectProviderFromNs(['ns1054.ui-dns.com', 'ns1054.ui-dns.de']);
    expect(provider?.id).toBe('ionos');
    expect(provider?.supportsDomainConnect).toBe(true);
  });

  it('maps Hostinger parking nameservers (dns-parking.com) to Hostinger', () => {
    const provider = detectProviderFromNs(['ns1.dns-parking.com', 'ns2.dns-parking.com']);
    expect(provider?.id).toBe('hostinger');
  });

  it('normalizes case and trailing dots before matching', () => {
    const provider = detectProviderFromNs(['NS37.DOMAINCONTROL.COM.']);
    expect(provider?.id).toBe('godaddy');
  });

  it('majority vote wins across mixed NS hosts', () => {
    const provider = detectProviderFromNs([
      'amy.ns.cloudflare.com',
      'ns37.domaincontrol.com',
      'ns38.domaincontrol.com',
    ]);
    expect(provider?.id).toBe('godaddy');
  });

  it('breaks ties deterministically by table order', () => {
    const provider = detectProviderFromNs(['ns37.domaincontrol.com', 'amy.ns.cloudflare.com']);
    expect(provider?.id).toBe('godaddy');
  });

  it('returns null for unknown or empty nameserver sets', () => {
    expect(detectProviderFromNs(['ns1.some-unheard-of-dns.io'])).toBeNull();
    expect(detectProviderFromNs([])).toBeNull();
  });
});

describe('isParkingNs (parked-domain signal)', () => {
  it('flags dns-parking.com hosts as parking', () => {
    expect(isParkingNs(['ns1.dns-parking.com', 'ns2.dns-parking.com'])).toBe(true);
  });

  it('does not flag live provider nameservers as parking', () => {
    expect(isParkingNs(['ns37.domaincontrol.com'])).toBe(false);
    expect(isParkingNs([])).toBe(false);
  });
});
