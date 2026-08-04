import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createWork,
  deriveIdentifier,
  FileWorkRepo,
  inverseRelation,
  isActiveCycle,
  isOverdue,
  isValidIdentifier,
  itemKey,
  RandomIds,
  type WorkService,
} from '../../src/index';

const ME = 'me@acme.com';
const SAM = 'sam@acme.com';

async function seedProject(service: WorkService) {
  const project = await service.createProject(ME, { name: 'Website Revamp' });
  const states = await service.listStates(project.id);
  return { project, states };
}

describe('work / domain helpers (SYS-TSK-002)', () => {
  it('validates and derives project identifiers', () => {
    expect(isValidIdentifier('WEB')).toBe(true);
    expect(isValidIdentifier('A1B2C3')).toBe(true);
    expect(isValidIdentifier('1AB')).toBe(false);
    expect(isValidIdentifier('TOOLONGX')).toBe(false);
    expect(isValidIdentifier('web')).toBe(false);
    expect(deriveIdentifier('Website Revamp')).toBe('WEB');
    expect(deriveIdentifier('!!!')).toBe('PRJ');
  });

  it('renders item keys and mirrors relations', () => {
    expect(itemKey({ identifier: 'WEB' }, 42)).toBe('WEB-42');
    expect(inverseRelation('blocks')).toBe('blocked_by');
    expect(inverseRelation('blocked_by')).toBe('blocks');
    expect(inverseRelation('relates_to')).toBe('relates_to');
    expect(inverseRelation('duplicate_of')).toBe('relates_to');
  });

  it('computes overdue and active-cycle windows', () => {
    expect(isOverdue({ dueDate: '2026-01-01', completedAt: null }, '2026-01-02')).toBe(true);
    expect(isOverdue({ dueDate: '2026-01-02', completedAt: null }, '2026-01-02')).toBe(false);
    expect(
      isOverdue({ dueDate: '2026-01-01', completedAt: '2026-01-01T10:00:00Z' }, '2026-02-01'),
    ).toBe(false);
    const cycle = {
      id: 'c',
      projectId: 'p',
      name: 'Sprint',
      startDate: '2026-01-01',
      endDate: '2026-01-14',
      createdBy: ME,
      createdAt: 'x',
    };
    expect(isActiveCycle(cycle, '2026-01-07')).toBe(true);
    expect(isActiveCycle(cycle, '2026-02-01')).toBe(false);
    expect(isActiveCycle({ ...cycle, endDate: null }, '2026-01-07')).toBe(false);
  });
});

describe('work / projects and states (SYS-TSK-002)', () => {
  it('creates a project with the default state set and a unique identifier', async () => {
    const { service } = createWork();
    const { project, states } = await seedProject(service);
    expect(project.identifier).toBe('WEB');
    expect(project.memberIds).toContain(ME);
    expect(states.map((s) => s.group)).toEqual([
      'backlog',
      'unstarted',
      'started',
      'completed',
      'cancelled',
    ]);
    expect(states.filter((s) => s.isDefault)).toHaveLength(1);
    await expect(
      service.createProject(ME, { name: 'Web Extras', identifier: 'WEB' }),
    ).rejects.toThrow(/already in use/);
    await expect(service.createProject(ME, { name: 'Bad', identifier: '9X' })).rejects.toThrow(
      /identifier/,
    );
  });

  it('updates, archives and hard-deletes with cascade', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const renamed = await service.updateProject(project.id, { name: 'Site', identifier: 'SITE' });
    expect(renamed.identifier).toBe('SITE');
    const item = await service.createItem(ME, project.id, { title: 'Task' });
    await service.addComment(ME, item.id, 'note');

    await service.archiveProject(project.id);
    expect(await service.listProjects()).toHaveLength(0);
    expect((await service.listProjects({ includeArchived: true }))[0]?.id).toBe(project.id);
    await service.restoreProject(project.id);
    expect(await service.listProjects()).toHaveLength(1);

    await service.deleteProject(project.id);
    expect(await service.listProjects({ includeArchived: true })).toHaveLength(0);
    await expect(service.getItem(item.id)).rejects.toThrow(/not found/);
    expect(await service.listComments(item.id)).toHaveLength(0);
  });

  it('manages custom states: create, default switch, guarded delete moving items', async () => {
    const { service } = createWork();
    const { project, states } = await seedProject(service);
    const review = await service.createState(project.id, {
      name: 'In Review',
      group: 'started',
      color: '#a855f7',
    });
    const started = states.find((s) => s.group === 'started');
    expect(review.order).toBeGreaterThan(started!.order);

    const item = await service.createItem(ME, project.id, { title: 'X', stateId: review.id });
    const defaultState = states.find((s) => s.isDefault)!;
    await expect(service.deleteState(ME, defaultState.id)).rejects.toThrow(/default/);
    await service.deleteState(ME, review.id);
    expect((await service.getItem(item.id)).stateId).toBe(defaultState.id);

    const done = states.find((s) => s.group === 'completed')!;
    await service.setDefaultState(done.id);
    const after = await service.listStates(project.id);
    expect(after.filter((s) => s.isDefault).map((s) => s.id)).toEqual([done.id]);
  });
});

describe('work / items (SYS-TSK-002)', () => {
  it('assigns sequential keys per project and validates cross-project refs', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const other = await service.createProject(ME, { name: 'Mobile App' });
    const a = await service.createItem(ME, project.id, { title: 'First' });
    const b = await service.createItem(ME, project.id, { title: 'Second' });
    expect([a.seq, b.seq]).toEqual([1, 2]);
    expect(await service.keyOf(b)).toBe('WEB-2');

    const otherStates = await service.listStates(other.id);
    await expect(
      service.createItem(ME, project.id, { title: 'Bad', stateId: otherStates[0]!.id }),
    ).rejects.toThrow(/another project/);
  });

  it('tracks completion timestamps as items move between state groups', async () => {
    const { service } = createWork();
    const { project, states } = await seedProject(service);
    const done = states.find((s) => s.group === 'completed')!;
    const todo = states.find((s) => s.isDefault)!;
    const item = await service.createItem(ME, project.id, { title: 'Ship it' });
    expect(item.completedAt).toBeNull();

    const completed = await service.updateItem(ME, item.id, { stateId: done.id });
    expect(completed.completedAt).toBeTruthy();
    const reopened = await service.updateItem(ME, item.id, { stateId: todo.id });
    expect(reopened.completedAt).toBeNull();
  });

  it('supports sub-items and refuses parent loops', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const parent = await service.createItem(ME, project.id, { title: 'Epic' });
    const child = await service.createItem(ME, project.id, { title: 'Story', parentId: parent.id });
    expect((await service.listChildren(parent.id)).map((i) => i.id)).toEqual([child.id]);
    await expect(service.updateItem(ME, parent.id, { parentId: child.id })).rejects.toThrow(
      /ancestor/,
    );
    // deleting the middle re-parents grandchildren upward
    const grandchild = await service.createItem(ME, project.id, {
      title: 'Subtask',
      parentId: child.id,
    });
    await service.deleteItem(child.id);
    expect((await service.getItem(grandchild.id)).parentId).toBe(parent.id);
  });

  it('mirrors relations on both items and cleans them up on delete', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const a = await service.createItem(ME, project.id, { title: 'A' });
    const b = await service.createItem(ME, project.id, { title: 'B' });
    await service.addRelation(ME, a.id, 'blocks', b.id);
    expect((await service.getItem(b.id)).relations).toEqual([{ type: 'blocked_by', itemId: a.id }]);

    await service.removeRelation(ME, a.id, 'blocks', b.id);
    expect((await service.getItem(a.id)).relations).toHaveLength(0);
    expect((await service.getItem(b.id)).relations).toHaveLength(0);

    await service.addRelation(ME, a.id, 'relates_to', b.id);
    await service.deleteItem(b.id);
    expect((await service.getItem(a.id)).relations).toHaveLength(0);
    await expect(service.addRelation(ME, a.id, 'blocks', a.id)).rejects.toThrow(/itself/);
  });

  it('archives items out of the default list and restores them', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const item = await service.createItem(ME, project.id, { title: 'Old' });
    await service.archiveItem(ME, item.id);
    expect(await service.listItems(project.id)).toHaveLength(0);
    expect(await service.listItems(project.id, { includeArchived: true })).toHaveLength(1);
    await service.restoreItem(ME, item.id);
    expect(await service.listItems(project.id)).toHaveLength(1);
  });

  it('lists items assigned to / created by a user across live projects only', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const second = await service.createProject(ME, { name: 'Ops' });
    await service.createItem(ME, project.id, { title: 'Mine', assigneeIds: [ME] });
    await service.createItem(SAM, second.id, { title: 'Theirs', assigneeIds: [ME, SAM] });
    expect(await service.listAssignedItems(ME)).toHaveLength(2);
    expect(await service.listCreatedItems(SAM)).toHaveLength(1);
    await service.archiveProject(second.id);
    expect(await service.listAssignedItems(ME)).toHaveLength(1);
  });
});

describe('work / labels, cycles, modules (SYS-TSK-002)', () => {
  it('updateLabel enforces the same per-project uniqueness as createLabel', async () => {
    const { service } = createWork();
    const project = await service.createProject(ME, { name: 'Web' });
    await service.createLabel(project.id, { name: 'Bug' });
    const feat = await service.createLabel(project.id, { name: 'Feature' });
    // Renaming onto an existing label (case-insensitive) must be rejected, matching createLabel.
    await expect(service.updateLabel(feat.id, { name: 'bug' })).rejects.toThrow(/exists/);
    // A case-only rename of the SAME label is not a duplicate.
    const renamed = await service.updateLabel(feat.id, { name: 'FEATURE' });
    expect(renamed.name).toBe('FEATURE');
  });

  it('labels are unique per project and detach from items on delete', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const bug = await service.createLabel(project.id, { name: 'Bug', color: '#ef4444' });
    await expect(service.createLabel(project.id, { name: 'bug' })).rejects.toThrow(/exists/);
    const item = await service.createItem(ME, project.id, { title: 'X', labelIds: [bug.id] });
    await service.deleteLabel(bug.id);
    expect((await service.getItem(item.id)).labelIds).toHaveLength(0);
  });

  it('cycles validate their date window and detach items on delete', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    await expect(
      service.createCycle(ME, project.id, {
        name: 'Bad',
        startDate: '2026-02-01',
        endDate: '2026-01-01',
      }),
    ).rejects.toThrow(/after/);
    const sprint = await service.createCycle(ME, project.id, {
      name: 'Sprint 1',
      startDate: '2026-01-01',
      endDate: '2026-01-14',
    });
    const item = await service.createItem(ME, project.id, { title: 'X', cycleId: sprint.id });
    await service.deleteCycle(sprint.id);
    expect((await service.getItem(item.id)).cycleId).toBeNull();
  });

  it('modules carry a lifecycle status and detach items on delete', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const auth = await service.createModule(ME, project.id, {
      name: 'Auth',
      status: 'in_progress',
    });
    const item = await service.createItem(ME, project.id, { title: 'X', moduleIds: [auth.id] });
    const paused = await service.updateModule(auth.id, { name: 'Auth', status: 'paused' });
    expect(paused.status).toBe('paused');
    await service.deleteModule(auth.id);
    expect((await service.getItem(item.id)).moduleIds).toHaveLength(0);
  });
});

describe('work / comments and activity (SYS-TSK-002)', () => {
  it('comments are author-owned and ordered', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const item = await service.createItem(ME, project.id, { title: 'X' });
    const first = await service.addComment(ME, item.id, 'first');
    await service.addComment(SAM, item.id, 'second');
    await expect(service.editComment(SAM, first.id, 'hijack')).rejects.toThrow(/author/);
    const edited = await service.editComment(ME, first.id, 'first (edited)');
    expect(edited.editedAt).toBeTruthy();
    await expect(service.deleteComment(SAM, first.id)).rejects.toThrow(/author/);
    expect((await service.listComments(item.id)).map((c) => c.body)).toEqual([
      'first (edited)',
      'second',
    ]);
  });

  it('records a readable activity trail for creation and property changes', async () => {
    const { service } = createWork();
    const { project, states } = await seedProject(service);
    const done = states.find((s) => s.group === 'completed')!;
    const bug = await service.createLabel(project.id, { name: 'Bug' });
    const item = await service.createItem(ME, project.id, { title: 'Fix header' });
    await service.updateItem(SAM, item.id, {
      stateId: done.id,
      priority: 'urgent',
      assigneeIds: [ME],
      labelIds: [bug.id],
      dueDate: '2026-03-01',
    });
    const trail = await service.listActivity(item.id);
    const byField = new Map(trail.map((a) => [a.field, a]));
    expect(byField.get('created')?.actorId).toBe(ME);
    expect(byField.get('state')).toMatchObject({ from: 'Todo', to: 'Done', actorId: SAM });
    expect(byField.get('priority')).toMatchObject({ from: 'none', to: 'urgent' });
    expect(byField.get('assignee')).toMatchObject({ from: null, to: ME });
    expect(byField.get('label')).toMatchObject({ from: null, to: 'Bug' });
    expect(byField.get('due date')).toMatchObject({ from: null, to: '2026-03-01' });
  });

  it('links require http(s) urls and log add/remove', async () => {
    const { service } = createWork();
    const { project } = await seedProject(service);
    const item = await service.createItem(ME, project.id, { title: 'X' });
    await expect(service.addLink(ME, item.id, { url: 'ftp://x' })).rejects.toThrow(/http/);
    const withLink = await service.addLink(ME, item.id, {
      url: 'https://example.com',
      title: 'Spec',
    });
    expect(withLink.links).toHaveLength(1);
    const removed = await service.removeLink(ME, item.id, withLink.links[0]!.id);
    expect(removed.links).toHaveLength(0);
  });
});

describe('work / durable file repo (SYS-TSK-002)', () => {
  let dir: string | null = null;
  afterEach(async () => {
    if (dir) await fs.rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it('persists every aggregate across a fresh repo instance', async () => {
    dir = await fs.mkdtemp(join(tmpdir(), 'work-store-'));
    const first = createWork({ repo: new FileWorkRepo(dir), ids: new RandomIds() });
    const project = await first.service.createProject(ME, { name: 'Durable' });
    const item = await first.service.createItem(ME, project.id, { title: 'Persisted' });
    await first.service.addComment(ME, item.id, 'still here');

    const second = createWork({ repo: new FileWorkRepo(dir), ids: new RandomIds() });
    const projects = await second.service.listProjects();
    expect(projects).toHaveLength(1);
    expect(await second.service.listStates(project.id)).toHaveLength(5);
    expect((await second.service.listItems(project.id))[0]?.title).toBe('Persisted');
    expect((await second.service.listComments(item.id))[0]?.body).toBe('still here');
    // RandomIds never collide with persisted records after "restart"
    const again = await second.service.createItem(ME, project.id, { title: 'Second' });
    expect(again.id).not.toBe(item.id);
    expect(again.seq).toBe(2);
  });
});
