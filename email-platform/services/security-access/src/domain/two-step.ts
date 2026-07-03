/**
 * SYS-SEC-001 — Two-step verification (2SV) policy.
 *
 * 2SV enforced for all users; admins must use phishing-resistant methods
 * (passkey / security key); SMS is excluded from satisfying enforcement.
 */

export type AuthMethod = 'password' | 'totp' | 'sms' | 'passkey' | 'security_key';

export type UserRole = 'admin' | 'super_admin' | 'member';

/** Methods resistant to phishing/credential-replay (FIDO2 / WebAuthn). */
export const PHISHING_RESISTANT: readonly AuthMethod[] = ['passkey', 'security_key'];

export function isPhishingResistant(method: AuthMethod): boolean {
  return PHISHING_RESISTANT.includes(method);
}

/** Methods that count as a valid second factor (SMS deliberately excluded). */
export function isSecondFactor(method: AuthMethod): boolean {
  return method === 'totp' || method === 'passkey' || method === 'security_key';
}

export interface TwoStepPolicy {
  /** 2SV required for every user. */
  enforced: boolean;
  /** Admins must register at least one phishing-resistant method. */
  adminRequirePhishingResistant: boolean;
  /** SMS is never enrollable as an enforcement factor. */
  allowSms: boolean;
}

export const DEFAULT_TWO_STEP_POLICY: TwoStepPolicy = {
  enforced: true,
  adminRequirePhishingResistant: true,
  allowSms: false,
};

export interface TwoStepEnrollment {
  role: UserRole;
  methods: AuthMethod[];
}

export interface TwoStepDecision {
  compliant: boolean;
  reasons: string[];
}

const isAdmin = (role: UserRole): boolean => role === 'admin' || role === 'super_admin';

/** Evaluate whether a user's enrolled factors satisfy the 2SV policy. */
export function evaluateTwoStep(policy: TwoStepPolicy, user: TwoStepEnrollment): TwoStepDecision {
  const reasons: string[] = [];
  if (!policy.enforced) {
    return { compliant: true, reasons: ['2sv-not-enforced'] };
  }

  const secondFactors = user.methods.filter(isSecondFactor);
  if (secondFactors.length === 0) {
    reasons.push('no-valid-second-factor');
  }

  if (!policy.allowSms && user.methods.includes('sms') && secondFactors.length === 0) {
    reasons.push('sms-not-accepted-as-enforcement-factor');
  }

  if (policy.adminRequirePhishingResistant && isAdmin(user.role)) {
    const hasResistant = user.methods.some(isPhishingResistant);
    if (!hasResistant) {
      reasons.push('admin-requires-phishing-resistant-method');
    }
  }

  return { compliant: reasons.length === 0, reasons };
}
