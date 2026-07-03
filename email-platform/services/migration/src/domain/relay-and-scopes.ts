/**
 * SYS-INT-003 — SMTP relay restricted to known IPs / authenticated senders.
 * SYS-INT-004 — API integrations use least-privilege OAuth scopes.
 */

export interface RelayPolicy {
  allowedIps: string[];
  requireAuth: boolean;
}

export interface RelayAttempt {
  ip: string;
  authenticated: boolean;
}

export function relayAllowed(policy: RelayPolicy, attempt: RelayAttempt): boolean {
  if (policy.requireAuth && !attempt.authenticated) return false;
  if (policy.allowedIps.length > 0 && !policy.allowedIps.includes(attempt.ip)) return false;
  return true;
}

/** Scopes considered "restricted" and therefore subject to approval governance. */
export const RESTRICTED_SCOPES: readonly string[] = [
  'mail.read.all',
  'mail.send.all',
  'directory.write',
  'admin.all',
];

export interface ScopeRequest {
  integration: string;
  scopes: string[];
  approvedRestricted: string[];
}

export interface ScopeDecision {
  granted: boolean;
  blockedScopes: string[];
}

/** Least-privilege: any restricted scope must be explicitly approved. */
export function evaluateScopes(request: ScopeRequest): ScopeDecision {
  const blocked = request.scopes.filter(
    (s) => RESTRICTED_SCOPES.includes(s) && !request.approvedRestricted.includes(s),
  );
  return { granted: blocked.length === 0, blockedScopes: blocked };
}
