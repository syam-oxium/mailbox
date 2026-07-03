import { describe, it, expect } from 'vitest';
import { evaluateSpf } from '../../src/domain/spf';
import { parseDmarc, evaluateDmarc, orgDomain } from '../../src/domain/dmarc';

describe('auth-email / SPF (SYS-AUTH-001)', () => {
  const zone: Record<string, string[]> = {
    'acme.com': ['v=spf1 ip4:198.51.100.0/24 include:_spf.relay.com -all'],
    '_spf.relay.com': ['v=spf1 ip4:203.0.113.5 -all'],
  };
  const lookup = (d: string) => zone[d];

  it('passes for an IP inside an ip4 CIDR', () => {
    expect(evaluateSpf('acme.com', '198.51.100.42', lookup)).toBe('pass');
  });

  it('passes via include chain', () => {
    expect(evaluateSpf('acme.com', '203.0.113.5', lookup)).toBe('pass');
  });

  it('fails (-all) for an unlisted IP', () => {
    expect(evaluateSpf('acme.com', '10.0.0.1', lookup)).toBe('fail');
  });

  it('returns none when no SPF record exists', () => {
    expect(evaluateSpf('nope.com', '1.2.3.4', lookup)).toBe('none');
  });
});

describe('auth-email / DMARC (SYS-AUTH-003)', () => {
  it('parses a policy record', () => {
    const rec = parseDmarc(['v=DMARC1; p=reject; adkim=s; pct=100']);
    expect(rec?.policy).toBe('reject');
    expect(rec?.adkim).toBe('s');
  });

  it('computes relaxed organizational alignment', () => {
    expect(orgDomain('mail.acme.com')).toBe('acme.com');
  });

  it('passes when SPF is aligned even if DKIM is absent', () => {
    const rec = parseDmarc(['v=DMARC1; p=reject']);
    const out = evaluateDmarc({
      fromDomain: 'acme.com',
      record: rec,
      spf: 'pass',
      spfDomain: 'mail.acme.com',
      dkim: 'none',
    });
    expect(out.result).toBe('pass');
    expect(out.disposition).toBe('deliver');
    expect(out.spfAligned).toBe(true);
  });

  it('rejects on failure when policy is p=reject', () => {
    const rec = parseDmarc(['v=DMARC1; p=reject']);
    const out = evaluateDmarc({
      fromDomain: 'acme.com',
      record: rec,
      spf: 'fail',
      spfDomain: 'evil.example',
      dkim: 'none',
    });
    expect(out.result).toBe('fail');
    expect(out.disposition).toBe('reject');
  });
});
