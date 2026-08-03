export * from './domain/task';
export * from './domain/work-project';
export * from './domain/work-state';
export * from './domain/work-meta';
export * from './domain/work-item';
export * from './domain/work-collab';
export * from './application/tasks-service';
export * from './application/work-service';
export type { TaskRepo, Clock, IdGenerator } from './ports/outbound/repositories';
export type { EntityRepo, WorkRepo } from './ports/outbound/work-repos';
export { SystemClock, SequentialIds, InMemoryTaskRepo } from './adapters/outbound/in-memory';
export { FileTaskRepo } from './adapters/outbound/file-store';
export { InMemoryWorkRepo, RandomIds } from './adapters/outbound/work-in-memory';
export { FileWorkRepo } from './adapters/outbound/work-file-store';

import { TasksService, type TasksDeps } from './application/tasks-service';
import { WorkService, type WorkDeps } from './application/work-service';
import { SystemClock, SequentialIds, InMemoryTaskRepo } from './adapters/outbound/in-memory';
import { InMemoryWorkRepo } from './adapters/outbound/work-in-memory';

export function createTasks(overrides: Partial<TasksDeps> = {}): {
  service: TasksService;
  repo: InMemoryTaskRepo;
} {
  const repo = (overrides.repo as InMemoryTaskRepo) ?? new InMemoryTaskRepo();
  const deps: TasksDeps = {
    repo,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
  };
  return { service: new TasksService(deps), repo };
}

/**
 * SYS-TSK-002 — work-management composition. Defaults are in-memory + sequential ids (fine for
 * demo/tests); durable deployments must inject FileWorkRepo AND RandomIds together (sequential
 * ids restart at 1 and collide with persisted records).
 */
export function createWork(overrides: Partial<WorkDeps> = {}): {
  service: WorkService;
  repo: WorkDeps['repo'];
} {
  const repo = overrides.repo ?? new InMemoryWorkRepo();
  const deps: WorkDeps = {
    repo,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
  };
  return { service: new WorkService(deps), repo };
}
