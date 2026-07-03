import { PermissionDeniedError } from '@email-platform/domain-core';
import { can } from '@email-platform/authn';
import type { Role } from '@email-platform/contracts';
import { DEFAULT_POLICY, applyPolicyPatch, type MailPolicy } from '../domain/policy';
import { GENESIS_HASH, computeHash, verifyChain, type AuditEntry } from '../domain/audit';
import type { AuditStore, Clock, PolicyStore } from '../ports/outbound/stores';

export interface Actor {
  userId: string;
  roles: Role[];
}

export interface AdminServiceDeps {
  policies: PolicyStore;
  audit: AuditStore;
  clock: Clock;
}

export class AdminControlPlane {
  constructor(private readonly deps: AdminServiceDeps) {}

  async getPolicy(scope = 'org'): Promise<MailPolicy> {
    return (await this.deps.policies.get(scope)) ?? DEFAULT_POLICY;
  }

  async updatePolicy(actor: Actor, patch: Partial<MailPolicy>, scope = 'org'): Promise<MailPolicy> {
    if (!can(actor.roles, 'admin.mail_policy.manage')) {
      throw new PermissionDeniedError('Not permitted to manage mail policy');
    }
    const current = await this.getPolicy(scope);
    const next = applyPolicyPatch(current, patch);
    await this.deps.policies.set(scope, next);
    await this.record(actor, 'policy.update', scope, { patch });
    return next;
  }

  /** Append a tamper-evident audit entry (SYS-WAM-005). */
  async record(
    actor: Actor,
    action: string,
    target: string,
    detail: Record<string, unknown> = {},
  ): Promise<AuditEntry> {
    const last = await this.deps.audit.last();
    const seq = (last?.seq ?? 0) + 1;
    const base = {
      seq,
      at: this.deps.clock.now().toISOString(),
      actorUserId: actor.userId,
      action,
      target,
      detail,
      prevHash: last?.hash ?? GENESIS_HASH,
    };
    const entry: AuditEntry = { ...base, hash: computeHash(base) };
    await this.deps.audit.append(entry);
    return entry;
  }

  async auditTrail(actor: Actor): Promise<{ entries: AuditEntry[]; intact: boolean }> {
    if (!can(actor.roles, 'admin.security_center.view')) {
      throw new PermissionDeniedError('Not permitted to view audit log');
    }
    const entries = await this.deps.audit.list();
    return { entries, intact: verifyChain(entries) };
  }
}
