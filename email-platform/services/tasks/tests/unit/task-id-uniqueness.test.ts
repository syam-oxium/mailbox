import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTasks, FileTaskRepo, RandomIds } from '../../src/index';

let dirs: string[] = [];
let seq = 0;
function tmp(): string {
  seq += 1;
  const d = join(tmpdir(), `ep-task-ids-${process.pid}-${seq}`);
  dirs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dirs) await fs.rm(d, { recursive: true, force: true });
  dirs = [];
});

/**
 * Regression guard for the durable-repo id rule (same class of bug as the mailbox/chat/work
 * collisions): SequentialIds restarts its counter at 1 on process restart, so over a persisted
 * FileTaskRepo a new task mints `task-1` again and silently overwrites the existing one. Durable
 * compositions must pair FileTaskRepo with RandomIds (mirrors the createWork wiring rule).
 */
describe('tasks / durable ids (restart collision)', () => {
  it('demonstrates the hazard: default SequentialIds collides across a restart', async () => {
    const dir = tmp();
    const first = createTasks({ repo: new FileTaskRepo(dir) });
    const a = await first.service.createTask('me@acme.com', { title: 'Ship report' });

    // Simulate a redeploy: fresh service (fresh SequentialIds counter), same durable directory.
    const second = createTasks({ repo: new FileTaskRepo(dir) });
    const b = await second.service.createTask('me@acme.com', { title: 'Book travel' });

    expect(b.id).toBe(a.id); // the collision — 'Book travel' overwrote 'Ship report'
    const tasks = await second.service.listTasks('me@acme.com');
    expect(tasks).toHaveLength(1);
  });

  it('RandomIds keeps both tasks across a restart', async () => {
    const dir = tmp();
    const first = createTasks({ repo: new FileTaskRepo(dir), ids: new RandomIds() });
    const a = await first.service.createTask('me@acme.com', { title: 'Ship report' });

    const second = createTasks({ repo: new FileTaskRepo(dir), ids: new RandomIds() });
    const b = await second.service.createTask('me@acme.com', { title: 'Book travel' });

    expect(b.id).not.toBe(a.id);
    const tasks = await second.service.listTasks('me@acme.com');
    expect(tasks).toHaveLength(2);
  });
});
