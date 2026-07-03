/**
 * SYS-SEC-003 — Protocol access governance (OAuth-only; legacy password disabled).
 * SYS-SEC-005 — Context-aware access (posture-based, monitor → active).
 */

export type ProtocolAuthMode = 'oauth' | 'password' | 'disabled';

export interface ProtocolAccessPolicy {
  imap: ProtocolAuthMode;
  pop: ProtocolAuthMode;
  smtp: ProtocolAuthMode;
}

export const OAUTH_ONLY_POLICY: ProtocolAccessPolicy = {
  imap: 'oauth',
  pop: 'oauth',
  smtp: 'oauth',
};

/** SYS-SEC-003: legacy (basic-auth) password access must be confirmed disabled. */
export function legacyPasswordDisabled(policy: ProtocolAccessPolicy): boolean {
  return policy.imap !== 'password' && policy.pop !== 'password' && policy.smtp !== 'password';
}

export type DevicePosture = 'managed' | 'compliant' | 'trusted_network' | 'unmanaged';

export type CaaMode = 'off' | 'monitor' | 'active';

export interface ContextAwareAccessPolicy {
  mode: CaaMode;
  /** Postures permitted to access the protected resource when `active`. */
  allowedPostures: DevicePosture[];
}

export type AccessDecision = 'allow' | 'monitor_allow' | 'deny';

export interface AccessContext {
  posture: DevicePosture;
}

/**
 * Evaluate a context-aware access decision. In `monitor` mode access is never
 * blocked but non-conforming posture is flagged (`monitor_allow`).
 */
export function evaluateContextAccess(
  policy: ContextAwareAccessPolicy,
  ctx: AccessContext,
): AccessDecision {
  if (policy.mode === 'off') return 'allow';
  const conforms = policy.allowedPostures.includes(ctx.posture);
  if (policy.mode === 'monitor') return conforms ? 'allow' : 'monitor_allow';
  return conforms ? 'allow' : 'deny';
}
