import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTasks, toggleDone, FileTaskRepo, type Task } from '../../src/index';

function baseTask(over: Partial<Task> = {}): Task {
  return {
    id: over.id ?? 't1',
    ownerId: over.ownerId ?? 'me@acme.com',
    title: over.title ?? 'Write report',
    notes: over.notes,
    done: over.done ?? false,
    dueDate: over.dueDate ?? null,
    createdAt: over.createdAt ?? '2026-01-01T00:00:00.000Z',
  };
}

describe('tasks / domain (SYS-TSK-001)', () => {
  it('toggleDone flips completion immutably', () => {
    const task = baseTask({ done: false });
    const toggled = toggleDone(task);
    expect(toggled.done).toBe(true);
    expect(task.done).toBe(false); // original untouched
    expect(toggleDone(toggled).done).toBe(false);
  });
});

describe('tasks / service CRUD (SYS-TSK-001)', () => {
  it('creates, lists, toggles, updates and deletes a task', async () => {
    const { service } = createTasks();
    const created = await service.createTask('me@acme.com', {
      title: 'Buy milk',
      dueDate: '2026-07-10',
    });
    expect(created.done).toBe(false);
    expect(created.dueDate).toBe('2026-07-10');

    const listed = await service.listTasks('me@acme.com');
    expect(listed).toHaveLength(1);

    const toggled = await service.toggleTask(created.id);
    expect(toggled.done).toBe(true);

    const patched = await service.updateTask(created.id, { title: 'Buy oat milk', done: false });
    expect(patched.title).toBe('Buy oat milk');
    expect(patched.done).toBe(false);

    await service.deleteTask(created.id);
    expect(await service.listTasks('me@acme.com')).toHaveLength(0);
  });

  it('rejects an empty title on create and update', async () => {
    const { service } = createTasks();
    await expect(service.createTask('me@acme.com', { title: '   ' })).rejects.toThrow(/title/);
    const t = await service.createTask('me@acme.com', { title: 'Real' });
    await expect(service.updateTask(t.id, { title: '' })).rejects.toThrow(/title/);
  });

  it('scopes the list to the owner and returns newest first', async () => {
    const { service } = createTasks();
    await service.createTask('me@acme.com', { title: 'A' });
    await service.createTask('me@acme.com', { title: 'B' });
    await service.createTask('other@acme.com', { title: 'C' });
    const mine = await service.listTasks('me@acme.com');
    expect(mine.map((t) => t.title)).toEqual(['B', 'A']);
  });

  it('throws NotFoundError toggling an unknown task', async () => {
    const { service } = createTasks();
    await expect(service.toggleTask('nope')).rejects.toThrow(/not found/);
  });
});

let dirs: string[] = [];
let seq = 0;
function tmpDir(): string {
  seq += 1;
  const d = join(tmpdir(), `ep-tsk-${process.pid}-${seq}`);
  dirs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dirs) await fs.rm(d, { recursive: true, force: true });
  dirs = [];
});

describe('tasks / FileTaskRepo round-trip', () => {
  it('persists tasks across instances (survives a restart)', async () => {
    const dir = tmpDir();
    const repo = new FileTaskRepo(dir);
    await repo.save(baseTask({ id: 'a', title: 'Persist me' }));

    const reopened = new FileTaskRepo(dir);
    expect((await reopened.get('a'))?.title).toBe('Persist me');
    expect(await reopened.listByOwner('me@acme.com')).toHaveLength(1);
  });

  it('upserts by id and deletes', async () => {
    const repo = new FileTaskRepo(tmpDir());
    await repo.save(baseTask({ id: 'a', title: 'v1' }));
    await repo.save(baseTask({ id: 'a', title: 'v2' }));
    expect(await repo.listByOwner('me@acme.com')).toHaveLength(1);
    expect((await repo.get('a'))?.title).toBe('v2');
    await repo.delete('a');
    expect(await repo.get('a')).toBeNull();
  });

  it('starts empty when the file is absent', async () => {
    const repo = new FileTaskRepo(tmpDir());
    expect(await repo.listByOwner('me@acme.com')).toEqual([]);
  });
});
