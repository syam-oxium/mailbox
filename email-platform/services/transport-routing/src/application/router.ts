import { classifyRecipient, type RouteDecision, type RoutingTable } from '../domain/routing';

export interface RoutingPlan {
  local: RouteDecision[];
  outbound: RouteDecision[];
  invalid: RouteDecision[];
}

/** Split a recipient list into local delivery vs outbound transport groups (Doc-1 CAP-RTE). */
export function planRouting(recipients: string[], table: RoutingTable): RoutingPlan {
  const plan: RoutingPlan = { local: [], outbound: [], invalid: [] };
  for (const r of recipients) {
    const decision = classifyRecipient(r, table);
    if (decision.kind === 'local') plan.local.push(decision);
    else if (decision.kind === 'invalid') plan.invalid.push(decision);
    else plan.outbound.push(decision);
  }
  return plan;
}
