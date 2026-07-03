import { describe, it, expect } from 'vitest';
import { buildAlertReport, routeAlert, severityFor } from '../../src/domain/alert-center';

const routing = {
  ownersByKind: {
    'spoofing-detected': ['secops@acme.com'],
    'suspicious-admin-action': ['ciso@acme.com'],
  },
  fallbackOwners: ['ops@acme.com'],
};

describe('alert center (SYS-WAM-004)', () => {
  it('classifies critical security alerts', () => {
    expect(severityFor('risky-allowlist-phishing')).toBe('critical');
    expect(severityFor('spoofing-detected')).toBe('critical');
    expect(severityFor('quota-warning')).toBe('warning');
    expect(severityFor('info')).toBe('info');
  });

  it('routes critical alerts to owners + emails admins, and always exports to the warehouse', () => {
    const routed = routeAlert(
      { id: '1', kind: 'spoofing-detected', message: 'Spoofed exec', at: 0 },
      routing,
    );
    expect(routed.owners).toEqual(['secops@acme.com']);
    expect(routed.emailAdmins).toBe(true);
    expect(routed.exportToWarehouse).toBe(true);
  });

  it('summarises a report with critical/warning counts', () => {
    const report = buildAlertReport(
      [
        { id: '1', kind: 'spoofing-detected', message: 'x', at: 0 },
        { id: '2', kind: 'quota-warning', message: 'y', at: 1 },
        { id: '3', kind: 'info', message: 'z', at: 2 },
      ],
      routing,
    );
    expect(report.total).toBe(3);
    expect(report.critical).toBe(1);
    expect(report.warning).toBe(1);
  });
});
