/**
 * SYS-CRM-003 — sales pipelines: an ordered set of stages, and deals that move across them.
 *
 * Deal value is stored in minor units (cents) as an integer. Floating-point currency drifts once
 * you start summing a board's worth of deals, and the pipeline total is a headline number.
 */

export interface Pipeline {
  id: string;
  name: string;
  /** ISO-4217, e.g. "USD". Applies to every deal on the pipeline. */
  currency: string;
  createdAt: string;
}

export interface PipelineStage {
  id: string;
  pipelineId: string;
  name: string;
  /** Ascending left-to-right board order. */
  position: number;
  color: string;
  createdAt: string;
}

export type DealStatus = 'open' | 'won' | 'lost';

export interface Deal {
  id: string;
  pipelineId: string;
  stageId: string;
  /** Null once the contact is deleted — the deal's history outlives the contact record. */
  contactId: string | null;
  conversationId?: string;
  /** Agent email. */
  assignedTo?: string;
  title: string;
  /** Minor units (cents) of the pipeline's currency. */
  valueMinor: number;
  notes?: string;
  /** ISO date (YYYY-MM-DD). */
  expectedCloseDate?: string;
  status: DealStatus;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
}

/** The stage set a new pipeline starts with. */
export const DEFAULT_STAGES: readonly { name: string; color: string }[] = [
  { name: 'New lead', color: '#94a3b8' },
  { name: 'Qualified', color: '#38bdf8' },
  { name: 'Proposal sent', color: '#a78bfa' },
  { name: 'Negotiation', color: '#fbbf24' },
  { name: 'Closed', color: '#34d399' },
] as const;

/** Board order: position, then name as a deterministic tiebreak. */
export function compareStages(a: PipelineStage, b: PipelineStage): number {
  return a.position - b.position || a.name.localeCompare(b.name);
}

/** Immutable — moves a deal to another stage of the same pipeline. */
export function moveToStage(deal: Deal, stageId: string, at: string): Deal {
  if (deal.stageId === stageId) return deal;
  return { ...deal, stageId, updatedAt: at };
}

/** Immutable — closes a deal won/lost, or reopens it. */
export function setDealStatus(deal: Deal, status: DealStatus, at: string): Deal {
  if (deal.status === status) return deal;
  return {
    ...deal,
    status,
    updatedAt: at,
    ...(status === 'open' ? { closedAt: undefined } : { closedAt: at }),
  };
}

/** Total minor units across deals. Open-only by default — won/lost are not forecast. */
export function pipelineValueMinor(deals: readonly Deal[], status: DealStatus = 'open'): number {
  return deals.reduce((sum, deal) => (deal.status === status ? sum + deal.valueMinor : sum), 0);
}
