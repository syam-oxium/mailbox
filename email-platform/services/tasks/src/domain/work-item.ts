/**
 * SYS-TSK-002 — Work item (issue). Lives in one project, moves through that project's states,
 * and can be nested (parentId), grouped into one cycle and any number of modules, related to
 * other items, and annotated with links.
 */

export type Priority = 'urgent' | 'high' | 'medium' | 'low' | 'none';

export const PRIORITIES: readonly Priority[] = ['urgent', 'high', 'medium', 'low', 'none'];

export type RelationType = 'blocks' | 'blocked_by' | 'relates_to' | 'duplicate_of';

export interface WorkItemRelation {
  type: RelationType;
  itemId: string;
}

export interface WorkLink {
  id: string;
  url: string;
  title?: string;
}

export interface WorkItem {
  id: string;
  projectId: string;
  /** Per-project sequential number; rendered as `IDENTIFIER-seq`. */
  seq: number;
  title: string;
  description?: string;
  stateId: string;
  priority: Priority;
  assigneeIds: string[];
  labelIds: string[];
  /** ISO date (YYYY-MM-DD). */
  startDate?: string | null;
  /** ISO date (YYYY-MM-DD). */
  dueDate?: string | null;
  parentId?: string | null;
  cycleId?: string | null;
  moduleIds: string[];
  relations: WorkItemRelation[];
  links: WorkLink[];
  /** Story points; null when unestimated. */
  estimate?: number | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  archivedAt?: string | null;
}

/** Mirror side written on the other item when a relation is added (A blocks B ⇒ B blocked_by A). */
export function inverseRelation(type: RelationType): RelationType {
  switch (type) {
    case 'blocks':
      return 'blocked_by';
    case 'blocked_by':
      return 'blocks';
    case 'duplicate_of':
      return 'relates_to';
    default:
      return 'relates_to';
  }
}

/** Priority rank for ordering (urgent first, none last). */
export function priorityRank(priority: Priority): number {
  return PRIORITIES.indexOf(priority);
}

/** True when the item has a due date strictly before today and is not finished. */
export function isOverdue(
  item: Pick<WorkItem, 'dueDate' | 'completedAt'>,
  todayIso: string,
): boolean {
  return Boolean(item.dueDate && item.dueDate < todayIso && !item.completedAt);
}
