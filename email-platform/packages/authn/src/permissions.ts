import type { Role } from '@email-platform/contracts';

/**
 * Least-privilege permission model (Doc-1 CAP-SEC/CAP-WAM, SYS-ADM-002). Permissions are granular
 * strings; roles map to permission sets. The genesis super-admin holds the wildcard.
 */
export type Permission =
  | 'mailbox.read'
  | 'mailbox.write'
  | 'mailbox.send'
  | 'shared_mailbox.assign'
  | 'shared_mailbox.manage'
  | 'admin.users.manage'
  | 'admin.roles.manage'
  | 'admin.mail_policy.manage'
  | 'admin.deliverability.view'
  | 'admin.quarantine.review'
  | 'admin.security_center.view'
  | 'compliance.retention.manage'
  | 'compliance.ediscovery.run'
  | 'admin.billing.manage'
  | 'documents.use'
  | 'documents.manage'
  | 'crm.settings.manage'
  | '*';

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: ['*'],
  delegated_admin: [
    'admin.users.manage',
    'admin.mail_policy.manage',
    'admin.deliverability.view',
    'admin.quarantine.review',
    'admin.security_center.view',
    'documents.use',
    'documents.manage',
    'crm.settings.manage',
  ],
  supervisor: ['shared_mailbox.assign', 'shared_mailbox.manage', 'mailbox.read', 'documents.use'],
  agent: [
    'mailbox.read',
    'mailbox.write',
    'mailbox.send',
    'shared_mailbox.assign',
    'documents.use',
  ],
  compliance_officer: ['compliance.retention.manage', 'compliance.ediscovery.run', 'documents.use'],
  user: ['mailbox.read', 'mailbox.write', 'mailbox.send', 'documents.use'],
};

export function permissionsForRoles(roles: Role[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const role of roles) {
    for (const p of ROLE_PERMISSIONS[role] ?? []) out.add(p);
  }
  return out;
}

export function can(roles: Role[], permission: Permission): boolean {
  const perms = permissionsForRoles(roles);
  return perms.has('*') || perms.has(permission);
}
