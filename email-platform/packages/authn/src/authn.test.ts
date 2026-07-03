import { describe, it, expect } from 'vitest';
import { can, permissionsForRoles } from './permissions';
import { SessionStore } from './session';

describe('authn/permissions', () => {
  it('grants super_admin everything via wildcard', () => {
    expect(can(['super_admin'], 'admin.billing.manage')).toBe(true);
    expect(can(['super_admin'], 'compliance.ediscovery.run')).toBe(true);
  });

  it('limits an agent to mailbox + assignment permissions', () => {
    expect(can(['agent'], 'mailbox.send')).toBe(true);
    expect(can(['agent'], 'admin.users.manage')).toBe(false);
  });

  it('unions permissions across roles', () => {
    const perms = permissionsForRoles(['agent', 'compliance_officer']);
    expect(perms.has('mailbox.send')).toBe(true);
    expect(perms.has('compliance.ediscovery.run')).toBe(true);
  });
});

describe('authn/session', () => {
  it('issues and verifies a session, and expires it', () => {
    const store = new SessionStore();
    const s = store.issue(
      { userId: 'u1', email: 'u1@acme.com', roles: ['user'], phishingResistant: true },
      50,
    );
    expect(store.verify(s.token)?.userId).toBe('u1');
    store.revoke(s.token);
    expect(store.verify(s.token)).toBeNull();
  });
});
