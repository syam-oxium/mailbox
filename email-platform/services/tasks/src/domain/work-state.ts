/**
 * SYS-TSK-002 — Workflow states. Every project owns its own editable set of states; each state
 * belongs to one of five fixed groups that drive progress math and board ordering. Exactly one
 * state per project is the default for newly created items.
 */

export type StateGroup = 'backlog' | 'unstarted' | 'started' | 'completed' | 'cancelled';

export const STATE_GROUPS: readonly StateGroup[] = [
  'backlog',
  'unstarted',
  'started',
  'completed',
  'cancelled',
];

export interface WorkState {
  id: string;
  projectId: string;
  name: string;
  group: StateGroup;
  /** Hex color. */
  color: string;
  /** Sort position within the group. */
  order: number;
  isDefault: boolean;
}

/** The state set every new project starts with (name, group, color, default flag). */
export const DEFAULT_STATES: ReadonlyArray<
  Pick<WorkState, 'name' | 'group' | 'color' | 'isDefault'>
> = [
  { name: 'Backlog', group: 'backlog', color: '#94a3b8', isDefault: false },
  { name: 'Todo', group: 'unstarted', color: '#3b82f6', isDefault: true },
  { name: 'In Progress', group: 'started', color: '#f59e0b', isDefault: false },
  { name: 'Done', group: 'completed', color: '#16a34a', isDefault: false },
  { name: 'Cancelled', group: 'cancelled', color: '#ef4444', isDefault: false },
];

/** Stable ordering: group order first, then in-group order, then name. */
export function compareStates(a: WorkState, b: WorkState): number {
  const groupDelta = STATE_GROUPS.indexOf(a.group) - STATE_GROUPS.indexOf(b.group);
  return groupDelta || a.order - b.order || a.name.localeCompare(b.name);
}
