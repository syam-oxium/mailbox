import type { Task } from '../../domain/task';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export interface TaskRepo {
  save(task: Task): Promise<void>;
  get(id: string): Promise<Task | null>;
  listByOwner(ownerId: string): Promise<Task[]>;
  delete(id: string): Promise<void>;
}
