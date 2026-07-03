import { describe, it, expect } from 'vitest';
import { createMigration } from '@email-platform/migration';

/** SYS-MTA-005 / SYS-INT-003 — authenticated submission only; unauthenticated relay refused. */
describe('Relay restriction (SYS-MTA-005 / SYS-INT-003)', () => {
  it('refuses an unauthenticated relay attempt', () => {
    const svc = createMigration({ relayPolicy: { allowedIps: [], requireAuth: true } });
    expect(svc.checkRelay({ ip: '198.51.100.7', authenticated: false })).toBe(false);
  });

  it('allows an authenticated submission', () => {
    const svc = createMigration({ relayPolicy: { allowedIps: [], requireAuth: true } });
    expect(svc.checkRelay({ ip: '198.51.100.7', authenticated: true })).toBe(true);
  });

  it('restricts relay to known IPs when an allow-list is set', () => {
    const svc = createMigration({
      relayPolicy: { allowedIps: ['203.0.113.9'], requireAuth: false },
    });
    expect(svc.checkRelay({ ip: '203.0.113.9', authenticated: false })).toBe(true);
    expect(svc.checkRelay({ ip: '10.0.0.1', authenticated: false })).toBe(false);
  });
});

/** SYS-INT-004 — least-privilege OAuth scopes; restricted scopes need explicit approval. */
describe('OAuth scope governance (SYS-INT-004)', () => {
  it('blocks an unapproved restricted scope', () => {
    const svc = createMigration();
    const decision = svc.authorizeScopes({
      integration: 'crm-sync',
      scopes: ['mail.send.all'],
      approvedRestricted: [],
    });
    expect(decision.granted).toBe(false);
    expect(decision.blockedScopes).toContain('mail.send.all');
  });

  it('grants when restricted scopes are explicitly approved', () => {
    const svc = createMigration();
    const decision = svc.authorizeScopes({
      integration: 'crm-sync',
      scopes: ['mail.send.all'],
      approvedRestricted: ['mail.send.all'],
    });
    expect(decision.granted).toBe(true);
  });
});
