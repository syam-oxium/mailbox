import { describe, it, expect } from 'vitest';
import {
  createSecurityAccess,
  evaluateTwoStep,
  DEFAULT_TWO_STEP_POLICY,
  scanDlp,
  evaluateContextAccess,
  evaluateCse,
  evaluateTls,
} from '../../src/index';

describe('security-access / 2SV (SYS-SEC-001)', () => {
  it('rejects users with no valid second factor', () => {
    const d = evaluateTwoStep(DEFAULT_TWO_STEP_POLICY, { role: 'member', methods: ['password'] });
    expect(d.compliant).toBe(false);
    expect(d.reasons).toContain('no-valid-second-factor');
  });

  it('does not accept SMS as the enforcement factor', () => {
    const d = evaluateTwoStep(DEFAULT_TWO_STEP_POLICY, {
      role: 'member',
      methods: ['password', 'sms'],
    });
    expect(d.compliant).toBe(false);
  });

  it('accepts a TOTP-enrolled member but requires phishing-resistant for admins', () => {
    expect(
      evaluateTwoStep(DEFAULT_TWO_STEP_POLICY, { role: 'member', methods: ['totp'] }).compliant,
    ).toBe(true);

    const admin = evaluateTwoStep(DEFAULT_TWO_STEP_POLICY, { role: 'admin', methods: ['totp'] });
    expect(admin.compliant).toBe(false);
    expect(admin.reasons).toContain('admin-requires-phishing-resistant-method');

    expect(
      evaluateTwoStep(DEFAULT_TWO_STEP_POLICY, { role: 'admin', methods: ['passkey'] }).compliant,
    ).toBe(true);
  });
});

describe('security-access / DLP (SYS-SEC-004)', () => {
  it('detects a valid (Luhn) credit-card number and blocks, redacting the sample', () => {
    const r = scanDlp('charge card 4242 4242 4242 4242 today', [
      { id: 'r1', name: 'cc', dataClass: 'credit_card', action: 'block' },
    ]);
    expect(r.action).toBe('block');
    expect(r.matches[0]?.sample.endsWith('4242')).toBe(true);
    expect(r.matches[0]?.sample).not.toContain('4242 4242');
  });

  it('ignores invalid card-like numbers and picks the most severe action', () => {
    const rules = [
      { id: 'r1', name: 'cc', dataClass: 'credit_card' as const, action: 'block' as const },
      { id: 'r2', name: 'ssn', dataClass: 'ssn' as const, action: 'quarantine' as const },
    ];
    const r = scanDlp('ssn 123-45-6789 and card 1234 5678 9012 3456', rules);
    expect(r.action).toBe('quarantine');
    expect(r.matches).toHaveLength(1);
  });
});

describe('security-access / context-aware access (SYS-SEC-005)', () => {
  it('monitors non-conforming posture without blocking, blocks when active', () => {
    expect(
      evaluateContextAccess(
        { mode: 'monitor', allowedPostures: ['managed'] },
        { posture: 'unmanaged' },
      ),
    ).toBe('monitor_allow');
    expect(
      evaluateContextAccess(
        { mode: 'active', allowedPostures: ['managed'] },
        { posture: 'unmanaged' },
      ),
    ).toBe('deny');
    expect(
      evaluateContextAccess(
        { mode: 'active', allowedPostures: ['managed'] },
        { posture: 'managed' },
      ),
    ).toBe('allow');
  });
});

describe('security-access / CSE + TLS (SYS-SEC-006/007)', () => {
  it('requires a KMS key when CSE is required', () => {
    expect(evaluateCse({ requirement: 'required' }).satisfied).toBe(false);
    expect(evaluateCse({ requirement: 'required', kmsKeyId: 'k1' }).satisfied).toBe(true);
    expect(evaluateCse({ requirement: 'not_required' }).satisfied).toBe(true);
  });

  it('requires MTA-STS enforcement', () => {
    expect(evaluateTls({ requireTls: true, mtaStsMode: 'testing' }).compliant).toBe(false);
    expect(evaluateTls({ requireTls: true, mtaStsMode: 'enforce' }).compliant).toBe(true);
  });
});

describe('security-access / service posture (SYS-SEC-002/003)', () => {
  it('reports a healthy default posture (OAuth-only, safety on, TLS enforced)', async () => {
    const { service } = createSecurityAccess();
    const posture = await service.posture();
    expect(posture.legacyPasswordDisabled).toBe(true);
    expect(posture.safetyEnabled).toBe(true);
    expect(posture.tls.compliant).toBe(true);
  });

  it('flags legacy password access after a misconfiguration', async () => {
    const { service } = createSecurityAccess();
    await service.updateConfig({
      protocolAccess: { imap: 'password', pop: 'oauth', smtp: 'oauth' },
    });
    const posture = await service.posture();
    expect(posture.legacyPasswordDisabled).toBe(false);
  });
});
