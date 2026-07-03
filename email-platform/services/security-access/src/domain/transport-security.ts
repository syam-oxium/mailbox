/**
 * SYS-SEC-002 — Anti-spoofing safety controls.
 * SYS-SEC-006 — Client-side encryption (CSE) where no-provider-access is required.
 * SYS-SEC-007 — TLS in transit + MTA-STS enforcement.
 */

export interface SafetySettings {
  /** Show banners on look-alike / unauthenticated senders. */
  spoofingBanners: boolean;
  /** Treat authentication failures as spam/quarantine candidates. */
  unauthenticatedActions: boolean;
  /** Attachment/link safety scanning hand-off enabled. */
  attachmentSafety: boolean;
}

export const DEFAULT_SAFETY: SafetySettings = {
  spoofingBanners: true,
  unauthenticatedActions: true,
  attachmentSafety: true,
};

export type CseRequirement = 'not_required' | 'required';

export interface CsePolicy {
  requirement: CseRequirement;
  /** External KMS reference; required when `requirement === 'required'`. */
  kmsKeyId?: string;
}

export interface CseStatus {
  satisfied: boolean;
  reason: string;
}

/** SYS-SEC-006: CSE must be configured wherever a no-provider-access rule exists. */
export function evaluateCse(policy: CsePolicy): CseStatus {
  if (policy.requirement === 'not_required') {
    return { satisfied: true, reason: 'documented-not-required' };
  }
  if (!policy.kmsKeyId) {
    return { satisfied: false, reason: 'cse-required-but-no-kms-key' };
  }
  return { satisfied: true, reason: 'cse-active' };
}

export interface TlsPolicy {
  /** Require TLS for outbound/inbound transport. */
  requireTls: boolean;
  /** Enforce (not just test) MTA-STS. */
  mtaStsMode: 'none' | 'testing' | 'enforce';
}

export interface TlsStatus {
  compliant: boolean;
  reasons: string[];
}

/** SYS-SEC-007: TLS verified and MTA-STS enforced. */
export function evaluateTls(policy: TlsPolicy): TlsStatus {
  const reasons: string[] = [];
  if (!policy.requireTls) reasons.push('tls-not-required');
  if (policy.mtaStsMode !== 'enforce') reasons.push('mta-sts-not-enforced');
  return { compliant: reasons.length === 0, reasons };
}
