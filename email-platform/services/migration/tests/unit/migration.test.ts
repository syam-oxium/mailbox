import { describe, it, expect } from 'vitest';
import { createMigration, foldInSource, evaluateScopes, relayAllowed } from '../../src/index';

describe('migration / pilot + cutover (SYS-INT-001)', () => {
  it('blocks cutover until a pilot batch verifies with matching counts', () => {
    const svc = createMigration();
    const job = svc.planJob('imap', 100);
    expect(job.scope).toBe('email_only');

    svc.startPilot(job.id, ['a@acme.com', 'b@acme.com']);
    expect(() => svc.cutover(job.id)).toThrow();

    // Mismatched counts → failed pilot.
    const bad = svc.verifyPilot(job.id, {
      expectedMessages: 500,
      importedMessages: 480,
      checksumMatches: true,
    });
    expect(bad.state).toBe('failed');

    svc.startPilot(job.id, ['a@acme.com']);
    const good = svc.verifyPilot(job.id, {
      expectedMessages: 500,
      importedMessages: 500,
      checksumMatches: true,
    });
    expect(good.state).toBe('pilot_verified');
    expect(svc.cutover(job.id).state).toBe('completed');
  });
});

describe('migration / auth-stack folding (SYS-INT-002)', () => {
  it('rejects a source that would break DMARC alignment', () => {
    const state = { orgDomain: 'acme.com', spfIncludes: [], dkimSelectors: ['default'] };
    const res = foldInSource(state, {
      id: 's1',
      name: 'rogue',
      fromDomain: 'evil.com',
    });
    expect(res.ok).toBe(false);
    expect(res.reasons).toContain('dmarc-alignment-would-fail');
  });

  it('accepts an aligned source and updates the SPF includes', () => {
    const svc = createMigration();
    const res = svc.foldSendingSource({
      id: 's2',
      name: 'marketing-relay',
      spfInclude: 'include:relay.acme.com',
      dkimSelector: 'mkt',
      fromDomain: 'acme.com',
    });
    expect(res.ok).toBe(true);
    expect(svc.authStackState().spfIncludes).toContain('include:relay.acme.com');
  });
});

describe('migration / relay restriction (SYS-INT-003)', () => {
  it('rejects unauthenticated/unknown relay attempts', () => {
    const policy = { allowedIps: ['10.0.0.1'], requireAuth: true };
    expect(relayAllowed(policy, { ip: '10.0.0.1', authenticated: true })).toBe(true);
    expect(relayAllowed(policy, { ip: '10.0.0.1', authenticated: false })).toBe(false);
    expect(relayAllowed(policy, { ip: '8.8.8.8', authenticated: true })).toBe(false);
  });
});

describe('migration / least-privilege scopes (SYS-INT-004)', () => {
  it('blocks unapproved restricted scopes', () => {
    expect(
      evaluateScopes({ integration: 'crm', scopes: ['mail.read'], approvedRestricted: [] }).granted,
    ).toBe(true);
    const decision = evaluateScopes({
      integration: 'crm',
      scopes: ['mail.send.all'],
      approvedRestricted: [],
    });
    expect(decision.granted).toBe(false);
    expect(decision.blockedScopes).toContain('mail.send.all');
  });
});
