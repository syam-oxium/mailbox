import type { SharedConversation } from './conversation';
import type { Member } from './shared-mailbox';

/** Auto-assignment + SLA (Doc-1 SYS-SMB-006/007). */

/** Round-robin auto-assignment across agents/managers, balancing current load. */
export function pickAssignee(members: Member[], load: Map<string, number>): string | null {
  const eligible = members.filter((m) => m.role === 'agent' || m.role === 'manager');
  if (eligible.length === 0) return null;
  return eligible
    .map((m) => ({ userId: m.userId, count: load.get(m.userId) ?? 0 }))
    .sort((a, b) => a.count - b.count || a.userId.localeCompare(b.userId))[0]!.userId;
}

export interface SlaPolicy {
  firstResponseMinutes: number;
  resolutionMinutes: number;
}

export interface SlaStatus {
  firstResponseDueAt: string;
  resolutionDueAt: string;
  firstResponseBreached: boolean;
  resolutionBreached: boolean;
}

export function computeSla(convo: SharedConversation, policy: SlaPolicy, now: Date): SlaStatus {
  const created = Date.parse(convo.createdAt);
  const firstResponseDue = created + policy.firstResponseMinutes * 60_000;
  const resolutionDue = created + policy.resolutionMinutes * 60_000;
  const nowMs = now.getTime();

  const firstResponseBreached = convo.firstResponseAt
    ? Date.parse(convo.firstResponseAt) > firstResponseDue
    : nowMs > firstResponseDue && convo.state !== 'closed';
  const resolutionBreached = convo.closedAt
    ? Date.parse(convo.closedAt) > resolutionDue
    : nowMs > resolutionDue && convo.state !== 'closed';

  return {
    firstResponseDueAt: new Date(firstResponseDue).toISOString(),
    resolutionDueAt: new Date(resolutionDue).toISOString(),
    firstResponseBreached,
    resolutionBreached,
  };
}
