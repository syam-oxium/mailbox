/**
 * SYS-DAU-003 — Recipient roles. A template declares roles (Client, Sender, …); placed fields
 * reference a role by id. An authored document binds each role to a concrete recipient. Pure.
 */

import { ValidationError } from '@email-platform/domain-core/errors';

/** A slot in the document (e.g. "Client") that fields are assigned to. */
export interface RecipientRole {
  id: string;
  name: string;
  /** Stable accent colour for the role's fields in the editor (hex). */
  color: string;
}

/** A role bound to a real person on an authored document. */
export interface RecipientBinding {
  roleId: string;
  email: string;
  name?: string;
}

const ROLE_COLORS = ['#2563eb', '#d97706', '#059669', '#7c3aed', '#db2777', '#0891b2'] as const;

export function roleColorFor(index: number): string {
  return ROLE_COLORS[index % ROLE_COLORS.length]!;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Ordered signer emails for the roles that own at least one field, in role order. */
export function signerBindings(
  roles: RecipientRole[],
  bindings: RecipientBinding[],
  roleIdsWithFields: Set<string>,
): RecipientBinding[] {
  const out: RecipientBinding[] = [];
  for (const role of roles) {
    if (!roleIdsWithFields.has(role.id)) continue;
    const binding = bindings.find((b) => b.roleId === role.id);
    if (binding && normalizeEmail(binding.email).includes('@')) {
      out.push({ ...binding, email: normalizeEmail(binding.email) });
    }
  }
  return out;
}

export function assertValidRole(name: string): string {
  const clean = name.trim();
  if (!clean) throw new ValidationError('a recipient role needs a name');
  return clean;
}
