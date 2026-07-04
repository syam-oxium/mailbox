import type { TaskRepo, Clock, IdGenerator } from '../../ports/outbound/repositories';
import type { Task } from '../../domain/task';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

export class InMemoryTaskRepo implements TaskRepo {
  private tasks = new Map<string, Task>();

  async save(task: Task): Promise<void> {
    this.tasks.set(task.id, task);
  }
  async get(id: string): Promise<Task | null> {
    return this.tasks.get(id) ?? null;
  }
  async listByOwner(ownerId: string): Promise<Task[]> {
    return [...this.tasks.values()].filter((t) => t.ownerId === ownerId);
  }
  async delete(id: string): Promise<void> {
    this.tasks.delete(id);
  }
}
