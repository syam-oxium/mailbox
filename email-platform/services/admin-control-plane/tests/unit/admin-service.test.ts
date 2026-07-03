import { describe, it, expect } from 'vitest';
import { createAdminControlPlane } from '../../src/index';
import { verifyChain } from '../../src/domain/audit';
import { PermissionDeniedError } from '@email-platform/domain-core';
import type { Actor } from '../../src/application/admin-service';

const admin: Actor = { userId: 'a1', roles: ['delegated_admin'] };
const user: Actor = { userId: 'u1', roles: ['user'] };

describe('admin-control-plane / policy', () => {
  it('updates org mail policy with validation and records an audit entry', async () => {
    const acp = createAdminControlPlane();
    const next = await acp.updatePolicy(admin, { attachmentMaxBytes: 10 * 1024 * 1024 });
    expect(next.attachmentMaxBytes).toBe(10 * 1024 * 1024);
    const trail = await acp.auditTrail(admin);
    expect(trail.entries.some((e) => e.action === 'policy.update')).toBe(true);
  });

  it('denies policy changes to non-admins (least privilege)', async () => {
    const acp = createAdminControlPlane();
    await expect(acp.updatePolicy(user, { dmarcRejectEnforced: false })).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });
});

describe('admin-control-plane / tamper-evident audit (SYS-WAM-005)', () => {
  it('builds a hash chain that detects tampering', async () => {
    const acp = createAdminControlPlane();
    await acp.record(admin, 'user.suspend', 'user:42');
    await acp.record(admin, 'domain.verify', 'acme.com');
    const { entries, intact } = await acp.auditTrail(admin);
    expect(intact).toBe(true);

    const tampered = entries.map((e, i) => (i === 0 ? { ...e, action: 'user.unsuspend' } : e));
    expect(verifyChain(tampered)).toBe(false);
  });
});
