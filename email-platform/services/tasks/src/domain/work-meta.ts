/**
 * SYS-TSK-002 — Project metadata aggregates: labels (colored tags on items), cycles (time-boxed
 * iterations) and modules (feature-scoped groupings with their own lifecycle status).
 */

export interface WorkLabel {
  id: string;
  projectId: string;
  name: string;
  /** Hex color. */
  color: string;
}

export interface Cycle {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  /** ISO date (YYYY-MM-DD). */
  startDate?: string | null;
  /** ISO date (YYYY-MM-DD). */
  endDate?: string | null;
  createdBy: string;
  createdAt: string;
}

export type ModuleStatus = 'planned' | 'in_progress' | 'paused' | 'completed' | 'cancelled';

export const MODULE_STATUSES: readonly ModuleStatus[] = [
  'planned',
  'in_progress',
  'paused',
  'completed',
  'cancelled',
];

export interface WorkModule {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  status: ModuleStatus;
  leadId?: string | null;
  /** ISO date (YYYY-MM-DD). */
  startDate?: string | null;
  /** ISO date (YYYY-MM-DD). */
  endDate?: string | null;
  createdBy: string;
  createdAt: string;
}

/** "today is inside the cycle window" — both bounds inclusive; open bounds never match. */
export function isActiveCycle(cycle: Cycle, todayIso: string): boolean {
  if (!cycle.startDate || !cycle.endDate) return false;
  return cycle.startDate <= todayIso && todayIso <= cycle.endDate;
}
