import type { Role } from '@email-platform/contracts';
import type { UserId, OrgUnitId } from '@email-platform/domain-core';

export type UserStatus = 'active' | 'suspended';

export interface User {
  id: UserId;
  email: string;
  displayName: string;
  roles: Role[];
  orgUnitId: OrgUnitId | null;
  status: UserStatus;
  /**
   * Optional job title / designation shown on the profile (e.g. "Head of Support"). Set at
   * provisioning time; the genesis admin leaves it undefined. Legacy records predate this field
   * (undefined) and are treated as "no designation" everywhere.
   */
  designation?: string;
  /** Whether the account has a phishing-resistant 2SV factor enrolled (Doc-1 SYS-SEC-001). */
  phishingResistant2sv: boolean;
  /**
   * Whether the user must set a new password before using the account. Set on admin provisioning /
   * reset and cleared once the user completes a self-serve password change. Legacy records predate
   * this field (undefined) and are treated as `false` everywhere via `user.mustChangePassword === true`.
   */
  mustChangePassword?: boolean;
  createdAt: string;
}

export function isSuperAdmin(user: User): boolean {
  return user.roles.includes('super_admin');
}

/** Admin accounts must use phishing-resistant 2SV (Doc-1 SYS-SEC-001). */
export function requiresPhishingResistant2sv(roles: Role[]): boolean {
  return roles.includes('super_admin') || roles.includes('delegated_admin');
}
