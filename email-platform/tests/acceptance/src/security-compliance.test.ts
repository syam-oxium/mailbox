import { describe, it, expect } from 'vitest';
import { createSecurityAccess } from '@email-platform/security-access';
import { createComplianceArchival } from '@email-platform/compliance-archival';
import { createInboundSecurity, type InboundMessage } from '@email-platform/inbound-security';

const cleanAuth = { spf: 'pass', dkim: 'pass', dmarc: 'pass', arc: 'pass' } as const;

/** SYS-SEC-001/004 — 2SV enforcement + DLP scanning. */
describe('Security access (SYS-SEC-001/004)', () => {
  it('requires a phishing-resistant factor for admins (SYS-SEC-001)', async () => {
    const { service } = createSecurityAccess();
    const weak = await service.checkTwoStep({ role: 'admin', methods: ['totp'] });
    expect(weak.compliant).toBe(false);
    expect(weak.reasons).toContain('admin-requires-phishing-resistant-method');

    const strong = await service.checkTwoStep({ role: 'admin', methods: ['security_key'] });
    expect(strong.compliant).toBe(true);
  });

  it('blocks content containing a credit-card number (SYS-SEC-004)', async () => {
    const { service } = createSecurityAccess();
    const result = await service.scanContent('card on file: 4111 1111 1111 1111');
    expect(result.action).toBe('block');
  });
});

/** SYS-CMP + SYS-ADM-005 — journaling, eDiscovery, legal hold, audit export. */
describe('Compliance & archival (SYS-CMP / SYS-ADM-005)', () => {
  it('journals mail and finds it via eDiscovery (SYS-CMP-003/004)', async () => {
    const { service } = createComplianceArchival();
    await service.journal({
      messageId: 'm-1',
      direction: 'outbound',
      from: 'ada@acme.example',
      to: ['ext@partner.com'],
      subject: 'Q2 numbers',
      body: 'revenue attached',
    });
    const hits = await service.search({ keyword: 'revenue' });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.messageId).toBe('m-1');
  });

  it('exports the audit trail to the analytics warehouse (SYS-ADM-005/SYS-CMP-005)', async () => {
    const { service, auditExport } = createComplianceArchival();
    const ref = await service.exportAudit('audit-warehouse');
    expect(ref).toBeTruthy();
    expect(auditExport.exports.length).toBeGreaterThan(0);
  });
});

/** SYS-ADM-004 / SYS-INB-006/009 — message tracing + justified investigation access. */
describe('Message tracing & investigation (SYS-ADM-004 / SYS-INB-009)', () => {
  const dangerous: InboundMessage = {
    id: 'in-1',
    from: 'attacker@evil.test',
    to: ['ada@acme.example'],
    subject: 'Invoice',
    body: 'see attached',
    auth: cleanAuth,
    attachments: [{ filename: 'invoice.exe', sha256: 'deadbeef', sizeBytes: 1024 }],
  };

  it('logs dispositions that are searchable for a support trace (SYS-ADM-004)', async () => {
    const { service } = createInboundSecurity();
    await service.process(dangerous);
    await service.process({
      ...dangerous,
      id: 'in-2',
      subject: 'Hello',
      attachments: [],
    });
    const quarantined = await service.searchDispositions({ disposition: 'quarantine' });
    expect(quarantined.some((d) => d.messageId === 'in-1')).toBe(true);
    const byText = await service.searchDispositions({ text: 'Invoice' });
    expect(byText.some((d) => d.messageId === 'in-1')).toBe(true);
  });

  it('demands a justification before exposing message content (SYS-INB-009)', async () => {
    const { service, audit } = createInboundSecurity();
    await service.process(dangerous);
    await expect(service.viewForInvestigation('reviewer-1', 'in-1', '  ')).rejects.toThrow(
      /justification/i,
    );
    await service.viewForInvestigation('reviewer-1', 'in-1', 'Support ticket #42');
    expect(audit.accesses.length).toBe(1);
  });
});
