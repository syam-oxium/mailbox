import { NotFoundError, ValidationError } from '@email-platform/domain-core';
import { toggleDone, type Task } from '../domain/task';
import type { TaskRepo, Clock, IdGenerator } from '../ports/outbound/repositories';

export interface TasksDeps {
  repo: TaskRepo;
  clock: Clock;
  ids: IdGenerator;
}

export interface CreateTaskInput {
  title: string;
  notes?: string;
  dueDate?: string | null;
}

export interface UpdateTaskPatch {
  title?: string;
  notes?: string;
  dueDate?: string | null;
  done?: boolean;
}

export class TasksService {
  constructor(private readonly deps: TasksDeps) {}

  // SYS-TSK-001 — create a task for one owner.
  async createTask(ownerId: string, input: CreateTaskInput): Promise<Task> {
    const title = input.title?.trim() ?? '';
    if (!title) throw new ValidationError('a task needs a title');
    const task: Task = {
      id: this.deps.ids.next('tsk'),
      ownerId,
      title,
      notes: input.notes?.trim() || undefined,
      done: false,
      dueDate: input.dueDate ?? null,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.save(task);
    return task;
  }

  // SYS-TSK-001 — flip completion.
  async toggleTask(id: string): Promise<Task> {
    const existing = await this.require(id);
    const updated = toggleDone(existing);
    await this.deps.repo.save(updated);
    return updated;
  }

  async updateTask(id: string, patch: UpdateTaskPatch): Promise<Task> {
    const existing = await this.require(id);
    const title = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!title) throw new ValidationError('a task needs a title');
    const updated: Task = {
      ...existing,
      title,
      notes: patch.notes !== undefined ? patch.notes.trim() || undefined : existing.notes,
      dueDate: patch.dueDate !== undefined ? patch.dueDate : existing.dueDate,
      done: patch.done ?? existing.done,
    };
    await this.deps.repo.save(updated);
    return updated;
  }

  async deleteTask(id: string): Promise<void> {
    await this.require(id);
    await this.deps.repo.delete(id);
  }

  // SYS-TSK-001 — the owner's list, newest first (id breaks createdAt ties deterministically).
  async listTasks(ownerId: string): Promise<Task[]> {
    const all = await this.deps.repo.listByOwner(ownerId);
    return [...all].sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    );
  }

  private async require(id: string): Promise<Task> {
    const task = await this.deps.repo.get(id);
    if (!task) throw new NotFoundError(`task ${id} not found`);
    return task;
  }
}
