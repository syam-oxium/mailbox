import { describe, it, expect } from 'vitest';
import {
  extractRuaMailboxes,
  summarizeAggregateReport,
  canEnforceMtaSts,
  buildMtaStsPolicy,
  buildTlsRptRecord,
  canPublishBimi,
  buildBimiRecord,
} from '../../src/domain/policy-records';

describe('DMARC rua aggregate reporting (SYS-AUTH-004)', () => {
  it('extracts monitored rua mailboxes', () => {
    expect(
      extractRuaMailboxes('v=DMARC1; p=reject; rua=mailto:dmarc@acme.com,mailto:agg@acme.com'),
    ).toEqual(['dmarc@acme.com', 'agg@acme.com']);
  });

  it('summarises an aggregate report and ranks failing sources for review', () => {
    const summary = summarizeAggregateReport({
      orgName: 'reporter',
      domain: 'acme.com',
      dateRange: { begin: 0, end: 1 },
      records: [
        { sourceIp: '198.51.100.1', count: 90, dkim: 'pass', spf: 'pass' },
        { sourceIp: '203.0.113.9', count: 8, dkim: 'fail', spf: 'fail' },
        { sourceIp: '203.0.113.9', count: 2, dkim: 'fail', spf: 'fail' },
      ],
    });
    expect(summary.total).toBe(100);
    expect(summary.passing).toBe(90);
    expect(summary.passRate).toBeCloseTo(0.9);
    expect(summary.failingSources[0]).toEqual({ sourceIp: '203.0.113.9', count: 10 });
  });
});

describe('MTA-STS enforce + TLS-RPT (SYS-AUTH-005)', () => {
  const now = Date.parse('2026-06-29T00:00:00Z');
  it('blocks enforce before a 2-week testing period, allows it after', () => {
    expect(canEnforceMtaSts(now - 5 * 24 * 3600 * 1000, now)).toBe(false);
    expect(canEnforceMtaSts(now - 15 * 24 * 3600 * 1000, now)).toBe(true);
  });
  it('builds a valid enforce policy and a TLS-RPT record', () => {
    const policy = buildMtaStsPolicy({ mode: 'enforce', mx: ['mx1.acme.com', 'mx2.acme.com'] });
    expect(policy).toContain('mode: enforce');
    expect(policy).toContain('mx: mx1.acme.com');
    expect(buildTlsRptRecord(['tlsrpt@acme.com'])).toBe('v=TLSRPTv1; rua=mailto:tlsrpt@acme.com');
  });
});

describe('BIMI (SYS-AUTH-006)', () => {
  it('only publishes once DMARC is at enforcement', () => {
    expect(canPublishBimi('none', 100)).toBe(false);
    expect(canPublishBimi('quarantine', 50)).toBe(false);
    expect(canPublishBimi('reject', 100)).toBe(true);
  });
  it('builds a BIMI record and requires an SVG logo', () => {
    expect(
      buildBimiRecord({ logoUrl: 'https://acme.com/logo.svg', vmcUrl: 'https://acme.com/vmc.pem' }),
    ).toBe('v=BIMI1; l=https://acme.com/logo.svg; a=https://acme.com/vmc.pem');
    expect(() => buildBimiRecord({ logoUrl: 'https://acme.com/logo.png' })).toThrow(/SVG/);
  });
});
