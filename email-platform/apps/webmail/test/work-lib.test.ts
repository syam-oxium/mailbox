import { describe, expect, it } from 'vitest';
import {
  activitySentence,
  filterItems,
  groupItems,
  orderItems,
  parseViewConfig,
  progressOf,
  viewConfigParams,
  type ItemVM,
  type StateVM,
} from '../app/mail/tasks/work-lib';

function item(over: Partial<ItemVM>): ItemVM {
  return {
    id: over.id ?? 'i1',
    key: over.key ?? 'WEB-1',
    projectId: 'p1',
    title: over.title ?? 'Item',
    stateId: over.stateId ?? 's-todo',
    priority: over.priority ?? 'none',
    assigneeIds: over.assigneeIds ?? [],
    labelIds: over.labelIds ?? [],
    startDate: over.startDate ?? null,
    dueDate: over.dueDate ?? null,
    parentId: null,
    cycleId: over.cycleId ?? null,
    moduleIds: over.moduleIds ?? [],
    estimate: null,
    subCount: 0,
    overdue: over.overdue ?? false,
    createdBy: 'me@acme.com',
    updatedAt: over.updatedAt ?? '2026-01-01T00:00:00Z',
    completedAt: over.completedAt ?? null,
  };
}

const states: StateVM[] = [
  { id: 's-todo', name: 'Todo', group: 'unstarted', color: '#3b82f6', isDefault: true },
  { id: 's-done', name: 'Done', group: 'completed', color: '#16a34a', isDefault: false },
];

describe('work-lib view config', () => {
  it('parses and serializes round-trip, ignoring junk', () => {
    const config = parseViewConfig({
      view: 'list',
      group: 'priority',
      order: 'due',
      state: 's-todo,s-done',
      q: 'nav',
      bogus: 'x',
    });
    expect(config.view).toBe('list');
    expect(config.groupBy).toBe('priority');
    expect(config.orderBy).toBe('due');
    expect(config.filters.states).toEqual(['s-todo', 's-done']);
    expect(viewConfigParams(config).get('state')).toBe('s-todo,s-done');
    // defaults serialize to an empty query
    expect(viewConfigParams(parseViewConfig({})).toString()).toBe('');
  });
});

describe('work-lib filtering/grouping/ordering', () => {
  const items = [
    item({ id: 'a', key: 'WEB-1', title: 'Fix nav', priority: 'urgent', stateId: 's-todo' }),
    item({
      id: 'b',
      key: 'WEB-2',
      title: 'Ship hero',
      priority: 'low',
      stateId: 's-done',
      completedAt: 'x',
    }),
    item({
      id: 'c',
      key: 'WEB-3',
      title: 'Nav copy',
      assigneeIds: ['me@a.com'],
      dueDate: '2026-01-05',
    }),
  ];

  it('filters by state, priority, assignee (incl. unassigned) and query', () => {
    const base = { states: [], priorities: [], assignees: [], labels: [], query: '' };
    expect(filterItems(items, { ...base, states: ['s-done'] }).map((i) => i.id)).toEqual(['b']);
    expect(filterItems(items, { ...base, priorities: ['urgent'] }).map((i) => i.id)).toEqual(['a']);
    expect(filterItems(items, { ...base, assignees: ['me@a.com'] }).map((i) => i.id)).toEqual([
      'c',
    ]);
    expect(filterItems(items, { ...base, assignees: ['none'] }).map((i) => i.id)).toEqual([
      'a',
      'b',
    ]);
    expect(filterItems(items, { ...base, query: 'nav' }).map((i) => i.id)).toEqual(['a', 'c']);
    expect(filterItems(items, { ...base, query: 'web-2' }).map((i) => i.id)).toEqual(['b']);
  });

  it('groups by state keeping empty buckets, with workflow order', () => {
    const groups = groupItems(items, 'state', {
      states,
      labels: [],
      members: [],
      cycles: [],
      modules: [],
    });
    expect(groups.map((g) => g.label)).toEqual(['Todo', 'Done']);
    expect(groups[0]?.items.map((i) => i.id)).toEqual(['a', 'c']);
  });

  it('orders by priority and due date', () => {
    expect(orderItems(items, 'priority')[0]?.id).toBe('a');
    expect(orderItems(items, 'due')[0]?.id).toBe('c');
  });

  it('computes progress from completed-group states', () => {
    const progress = progressOf(items, states);
    expect(progress).toMatchObject({ total: 3, completed: 1, pct: 33 });
  });
});

describe('work-lib activity sentences', () => {
  it('renders readable sentences for common transitions', () => {
    const base = { id: 'a1', actorId: 'me', at: '2026-01-01T00:00:00Z' };
    expect(activitySentence({ ...base, field: 'created', from: null, to: 'X' })).toBe(
      'created this work item',
    );
    expect(activitySentence({ ...base, field: 'state', from: 'Todo', to: 'Done' })).toBe(
      'changed state from Todo to Done',
    );
    expect(activitySentence({ ...base, field: 'assignee', from: null, to: 'sam@acme.com' })).toBe(
      'added assignee sam@acme.com',
    );
    expect(activitySentence({ ...base, field: 'label', from: 'Bug', to: null })).toBe(
      'removed label Bug',
    );
  });
});
