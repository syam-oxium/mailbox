import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import {
  createComplianceArchival,
  effectiveRetention,
  applyFooter,
  type RetentionRule,
} from '../../src/index';

const DAY = 24 * 60 * 60 * 1000;

describe('compliance-archival / retention (SYS-CMP-002)', () => {
  it('applies the longest applicable rule when a record matches multiple classes', () => {
    const rules: RetentionRule[] = [
      { id: 'short', dataClass: 'default', retentionDays: 30 },
      { id: 'long', dataClass: 'financial', retentionDays: 2555 },
    ];
    const v = effectiveRetention(
      { dataClasses: ['default', 'financial'], journaledAt: new Date('2026-01-01T00:00:00Z') },
      rules,
    );
    expect(v.governingRuleId).toBe('long');
  });

  it('treats an indefinite (legal) rule as never-expiring', () => {
    const rules: RetentionRule[] = [
      { id: 'd', dataClass: 'default', retentionDays: 30 },
      { id: 'legal', dataClass: 'legal', indefinite: true, retentionDays: 0 },
    ];
    const v = effectiveRetention({ dataClasses: ['legal'], journaledAt: new Date() }, rules);
    expect(v.expiresAt).toBeNull();
  });
});

describe('compliance-archival / journaling + purge (SYS-CMP-001/003)', () => {
  it('captures messages immutably and purges only past-retention, unheld records', async () => {
    const clock = new FakeClock(new Date('2026-01-01T00:00:00Z'));
    const { service } = createComplianceArchival({
      clock,
      retentionRules: [{ id: 'd', dataClass: 'default', retentionDays: 30 }],
    });

    await service.journal({
      messageId: 'm1',
      direction: 'inbound',
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Hello',
      body: 'plain note',
    });

    // Before expiry: nothing purged.
    clock.advance(10 * DAY);
    expect((await service.purgeExpired()).purged).toHaveLength(0);

    // After expiry: purged.
    clock.advance(25 * DAY);
    const report = await service.purgeExpired();
    expect(report.purged).toHaveLength(1);
  });
});

describe('compliance-archival / legal hold + eDiscovery (SYS-CMP-004)', () => {
  it('preserves held records past retention and supports search + export', async () => {
    const clock = new FakeClock(new Date('2026-01-01T00:00:00Z'));
    const { service, auditExport } = createComplianceArchival({
      clock,
      retentionRules: [{ id: 'd', dataClass: 'default', retentionDays: 1 }],
    });

    await service.journal({
      messageId: 'm-hold',
      direction: 'inbound',
      from: 'witness@x.com',
      to: ['me@acme.com'],
      subject: 'Project Falcon update',
      body: 'sensitive details',
    });

    await service.placeHold({ name: 'Falcon Litigation', custodians: ['witness@x.com'] });

    clock.advance(5 * DAY);
    const report = await service.purgeExpired();
    expect(report.purged).toHaveLength(0);
    expect(report.retainedByHold).toHaveLength(1);

    const hits = await service.search({ keyword: 'falcon' });
    expect(hits).toHaveLength(1);

    const bundle = await service.exportSearch({ custodian: 'witness@x.com' });
    expect(bundle.count).toBe(1);
    expect(auditExport.exports).toHaveLength(1);
  });

  it('releasing a hold allows subsequent purge', async () => {
    const clock = new FakeClock(new Date('2026-01-01T00:00:00Z'));
    const { service } = createComplianceArchival({
      clock,
      retentionRules: [{ id: 'd', dataClass: 'default', retentionDays: 1 }],
    });
    await service.journal({
      messageId: 'm',
      direction: 'inbound',
      from: 'w@x.com',
      to: ['me@acme.com'],
      subject: 's',
      body: 'b',
    });
    const hold = await service.placeHold({ name: 'h', custodians: ['w@x.com'] });
    clock.advance(5 * DAY);
    expect((await service.purgeExpired()).purged).toHaveLength(0);
    await service.releaseHold(hold.id);
    expect((await service.purgeExpired()).purged).toHaveLength(1);
  });
});

describe('compliance-archival / footer (SYS-CMP-006)', () => {
  it('appends a footer for external recipients only when enabled, once', () => {
    const rule = { enabled: true, text: 'Confidential. Do not forward.', externalOnly: true };
    const out = applyFooter('Body', rule, true);
    expect(out).toContain('Confidential');
    expect(applyFooter(out, rule, true)).toBe(out); // idempotent
    expect(applyFooter('Body', rule, false)).toBe('Body'); // internal: untouched
  });
});

describe('compliance-archival / audit export (SYS-CMP-005)', () => {
  it('exports the full journal to the warehouse', async () => {
    const { service, auditExport } = createComplianceArchival();
    await service.journal({
      messageId: 'm',
      direction: 'outbound',
      from: 'me@acme.com',
      to: ['x@y.com'],
      subject: 's',
      body: 'b',
    });
    const ref = await service.exportAudit();
    expect(ref).toContain('export');
    expect(auditExport.exports).toHaveLength(1);
  });
});
