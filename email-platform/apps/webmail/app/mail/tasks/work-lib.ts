/**
 * Client-safe view models + pure view helpers for the work-management section. Server pages map
 * domain objects (from @email-platform/tasks) into these VMs; client components import ONLY this
 * file so no node-only service code leaks into the browser bundle.
 */

export type StateGroup = 'backlog' | 'unstarted' | 'started' | 'completed' | 'cancelled';
export type Priority = 'urgent' | 'high' | 'medium' | 'low' | 'none';
export type ModuleStatus = 'planned' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
export type RelationType = 'blocks' | 'blocked_by' | 'relates_to' | 'duplicate_of';

export interface MemberVM {
  /** Stable id — the member's email address. */
  id: string;
  name: string;
}

export interface StateVM {
  id: string;
  name: string;
  group: StateGroup;
  color: string;
  isDefault: boolean;
}

export interface LabelVM {
  id: string;
  name: string;
  color: string;
}

export interface CycleVM {
  id: string;
  name: string;
  description?: string;
  startDate: string | null;
  endDate: string | null;
  active: boolean;
}

export interface ModuleVM {
  id: string;
  name: string;
  description?: string;
  status: ModuleStatus;
  leadId: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface ItemVM {
  id: string;
  /** "WEB-42". */
  key: string;
  projectId: string;
  title: string;
  description?: string;
  stateId: string;
  priority: Priority;
  assigneeIds: string[];
  labelIds: string[];
  startDate: string | null;
  dueDate: string | null;
  parentId: string | null;
  cycleId: string | null;
  moduleIds: string[];
  estimate: number | null;
  subCount: number;
  overdue: boolean;
  createdBy: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface ProjectVM {
  id: string;
  name: string;
  identifier: string;
  description?: string;
  color: string;
  icon?: string;
  leadId: string | null;
  memberIds: string[];
}

export interface LinkVM {
  id: string;
  url: string;
  title?: string;
}

export interface RelationVM {
  type: RelationType;
  item: { id: string; key: string; title: string; stateColor: string };
}

export interface CommentVM {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
}

export interface ActivityVM {
  id: string;
  actorId: string;
  at: string;
  field: string;
  from: string | null;
  to: string | null;
}

/** Everything the peek/detail panel needs, resolved server-side in one call. */
export interface ItemDetailVM {
  item: ItemVM;
  parent: { id: string; key: string; title: string } | null;
  children: ItemVM[];
  relations: RelationVM[];
  links: LinkVM[];
  comments: CommentVM[];
  activity: ActivityVM[];
}

/** Client-safe mirror of the service's create/update item payloads. */
export interface CreateItemInput {
  title?: string;
  description?: string;
  stateId?: string;
  priority?: Priority;
  assigneeIds?: string[];
  labelIds?: string[];
  startDate?: string | null;
  dueDate?: string | null;
  parentId?: string | null;
  cycleId?: string | null;
  moduleIds?: string[];
  estimate?: number | null;
}

// --------------------------------------------------------------------- meta

export const STATE_GROUPS: readonly StateGroup[] = [
  'backlog',
  'unstarted',
  'started',
  'completed',
  'cancelled',
];

export const STATE_GROUP_LABEL: Record<StateGroup, string> = {
  backlog: 'Backlog',
  unstarted: 'Todo',
  started: 'In progress',
  completed: 'Done',
  cancelled: 'Cancelled',
};

export const PRIORITIES: readonly Priority[] = ['urgent', 'high', 'medium', 'low', 'none'];

export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  none: 'No priority',
};

export const MODULE_STATUS_LABEL: Record<ModuleStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  paused: 'Paused',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const MODULE_STATUS_COLOR: Record<ModuleStatus, string> = {
  planned: '#6b7280',
  in_progress: '#f59e0b',
  paused: '#f97316',
  completed: '#16a34a',
  cancelled: '#ef4444',
};

export const RELATION_LABEL: Record<RelationType, string> = {
  blocks: 'Blocks',
  blocked_by: 'Blocked by',
  relates_to: 'Relates to',
  duplicate_of: 'Duplicate of',
};

/** "sam@acme.com" → "Sam", "Sam Rivera" → "Sam Rivera" (already a name). */
export function displayName(member: MemberVM | undefined, id: string): string {
  if (member && member.name) return member.name;
  const local = id.split('@')[0] ?? id;
  return local.charAt(0).toUpperCase() + local.slice(1);
}

/** Up-to-two-letter initials for avatars. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.charAt(0) ?? '?';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return (first + last).toUpperCase();
}

// ---------------------------------------------------- view state (URL params)

export type ViewKind = 'list' | 'board' | 'table' | 'calendar';
export type GroupBy = 'state' | 'priority' | 'assignee' | 'label' | 'cycle' | 'module' | 'none';
export type OrderBy = 'manual' | 'priority' | 'due' | 'created' | 'updated';

export interface ViewFilters {
  states: string[];
  priorities: Priority[];
  assignees: string[];
  labels: string[];
  query: string;
}

export interface ViewConfig {
  view: ViewKind;
  groupBy: GroupBy;
  orderBy: OrderBy;
  filters: ViewFilters;
}

export const DEFAULT_VIEW: ViewConfig = {
  view: 'board',
  groupBy: 'state',
  orderBy: 'manual',
  filters: { states: [], priorities: [], assignees: [], labels: [], query: '' },
};

function csv(value: string | undefined): string[] {
  return value ? value.split(',').filter(Boolean) : [];
}

/** Parse the view config out of a page's searchParams (unknown keys ignored). */
export function parseViewConfig(params: Record<string, string | string[] | undefined>): ViewConfig {
  const one = (key: string): string | undefined => {
    const v = params[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const view = one('view');
  const groupBy = one('group');
  const orderBy = one('order');
  return {
    view: view === 'list' || view === 'table' || view === 'calendar' ? view : 'board',
    groupBy:
      groupBy === 'priority' ||
      groupBy === 'assignee' ||
      groupBy === 'label' ||
      groupBy === 'cycle' ||
      groupBy === 'module' ||
      groupBy === 'none'
        ? groupBy
        : 'state',
    orderBy:
      orderBy === 'priority' || orderBy === 'due' || orderBy === 'created' || orderBy === 'updated'
        ? orderBy
        : 'manual',
    filters: {
      states: csv(one('state')),
      priorities: csv(one('priority')) as Priority[],
      assignees: csv(one('assignee')),
      labels: csv(one('label')),
      query: one('q') ?? '',
    },
  };
}

/** Serialize a view config back into query params (defaults omitted for clean URLs). */
export function viewConfigParams(config: ViewConfig): URLSearchParams {
  const params = new URLSearchParams();
  if (config.view !== DEFAULT_VIEW.view) params.set('view', config.view);
  if (config.groupBy !== DEFAULT_VIEW.groupBy) params.set('group', config.groupBy);
  if (config.orderBy !== DEFAULT_VIEW.orderBy) params.set('order', config.orderBy);
  if (config.filters.states.length) params.set('state', config.filters.states.join(','));
  if (config.filters.priorities.length) params.set('priority', config.filters.priorities.join(','));
  if (config.filters.assignees.length) params.set('assignee', config.filters.assignees.join(','));
  if (config.filters.labels.length) params.set('label', config.filters.labels.join(','));
  if (config.filters.query) params.set('q', config.filters.query);
  return params;
}

export function activeFilterCount(filters: ViewFilters): number {
  return (
    filters.states.length +
    filters.priorities.length +
    filters.assignees.length +
    filters.labels.length +
    (filters.query ? 1 : 0)
  );
}

// ------------------------------------------------------- filter/group/order

export function filterItems(items: ItemVM[], filters: ViewFilters): ItemVM[] {
  const q = filters.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.states.length && !filters.states.includes(item.stateId)) return false;
    if (filters.priorities.length && !filters.priorities.includes(item.priority)) return false;
    if (
      filters.assignees.length &&
      !item.assigneeIds.some((a) => filters.assignees.includes(a)) &&
      !(filters.assignees.includes('none') && item.assigneeIds.length === 0)
    ) {
      return false;
    }
    if (filters.labels.length && !item.labelIds.some((l) => filters.labels.includes(l)))
      return false;
    if (q && !item.title.toLowerCase().includes(q) && !item.key.toLowerCase().includes(q))
      return false;
    return true;
  });
}

const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };

export function orderItems(items: ItemVM[], orderBy: OrderBy): ItemVM[] {
  const sorted = [...items];
  switch (orderBy) {
    case 'priority':
      return sorted.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    case 'due':
      return sorted.sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
    case 'created':
      return sorted.sort((a, b) => b.id.localeCompare(a.id));
    case 'updated':
      return sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    default:
      return sorted; // manual = seq order as delivered by the server
  }
}

export interface GroupVM {
  key: string;
  label: string;
  color?: string;
  items: ItemVM[];
}

export interface GroupContext {
  states: StateVM[];
  labels: LabelVM[];
  members: MemberVM[];
  cycles: CycleVM[];
  modules: ModuleVM[];
}

/**
 * Bucket items for the current group-by. Buckets keep a stable, meaningful order (workflow order
 * for states, rank for priorities) and empty buckets are kept so board columns don't vanish.
 */
export function groupItems(items: ItemVM[], groupBy: GroupBy, ctx: GroupContext): GroupVM[] {
  if (groupBy === 'none') return [{ key: 'all', label: 'All items', items }];
  if (groupBy === 'state') {
    return ctx.states.map((s) => ({
      key: s.id,
      label: s.name,
      color: s.color,
      items: items.filter((i) => i.stateId === s.id),
    }));
  }
  if (groupBy === 'priority') {
    return PRIORITIES.map((p) => ({
      key: p,
      label: PRIORITY_LABEL[p],
      items: items.filter((i) => i.priority === p),
    }));
  }
  if (groupBy === 'assignee') {
    const buckets: GroupVM[] = ctx.members.map((m) => ({
      key: m.id,
      label: m.name,
      items: items.filter((i) => i.assigneeIds.includes(m.id)),
    }));
    buckets.push({
      key: 'none',
      label: 'Unassigned',
      items: items.filter((i) => i.assigneeIds.length === 0),
    });
    return buckets;
  }
  if (groupBy === 'label') {
    const buckets: GroupVM[] = ctx.labels.map((l) => ({
      key: l.id,
      label: l.name,
      color: l.color,
      items: items.filter((i) => i.labelIds.includes(l.id)),
    }));
    buckets.push({
      key: 'none',
      label: 'No label',
      items: items.filter((i) => i.labelIds.length === 0),
    });
    return buckets;
  }
  if (groupBy === 'cycle') {
    const buckets: GroupVM[] = ctx.cycles.map((c) => ({
      key: c.id,
      label: c.name,
      items: items.filter((i) => i.cycleId === c.id),
    }));
    buckets.push({ key: 'none', label: 'No cycle', items: items.filter((i) => !i.cycleId) });
    return buckets;
  }
  const buckets: GroupVM[] = ctx.modules.map((m) => ({
    key: m.id,
    label: m.name,
    items: items.filter((i) => i.moduleIds.includes(m.id)),
  }));
  buckets.push({
    key: 'none',
    label: 'No module',
    items: items.filter((i) => i.moduleIds.length === 0),
  });
  return buckets;
}

// ------------------------------------------------------------------ progress

export interface ProgressVM {
  total: number;
  completed: number;
  started: number;
  pct: number;
}

/** Completion progress across a set of items given the project's states. */
export function progressOf(items: ItemVM[], states: StateVM[]): ProgressVM {
  const groupOf = new Map(states.map((s) => [s.id, s.group]));
  const total = items.length;
  const completed = items.filter((i) => groupOf.get(i.stateId) === 'completed').length;
  const started = items.filter((i) => groupOf.get(i.stateId) === 'started').length;
  return {
    total,
    completed,
    started,
    pct: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/**
 * "Aug 4" style short date for chips; returns null for empty values. Deterministic (fixed
 * month table, never toLocaleDateString) because these chips render on the SERVER too — a
 * locale-dependent format hydration-mismatches whenever the browser locale orders day/month
 * differently than the server.
 */
export function shortDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** "August 2026" style label for the calendar view header (same determinism rule as shortDate). */
export function monthYearLabel(year: number, monthIndex: number): string {
  const FULL = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ] as const;
  return `${FULL[monthIndex] ?? ''} ${year}`;
}

/** Relative "2h ago" formatting for comments/activity timestamps. */
export function timeAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const s = Math.max(0, Math.floor((now - then) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  const date = new Date(iso);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** Human sentence for one activity entry ("changed state from Todo to Done"). */
export function activitySentence(entry: ActivityVM): string {
  const { field, from, to } = entry;
  if (field === 'created') return 'created this work item';
  if (field === 'description') return 'updated the description';
  if (field === 'archived') return to ? 'archived this work item' : 'restored this work item';
  if (field === 'relation') {
    return to ? `added relation ${to}` : `removed relation ${from ?? ''}`.trim();
  }
  if (field === 'link') return to ? `added link ${to}` : 'removed a link';
  if (from != null && to != null) return `changed ${field} from ${from} to ${to}`;
  if (to != null) return `added ${field} ${to}`;
  if (from != null) return `removed ${field} ${from}`;
  return `updated ${field}`;
}
