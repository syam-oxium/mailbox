export * from './domain/task';
export * from './application/tasks-service';
export type { TaskRepo, Clock, IdGenerator } from './ports/outbound/repositories';
export { SystemClock, SequentialIds, InMemoryTaskRepo } from './adapters/outbound/in-memory';
export { FileTaskRepo } from './adapters/outbound/file-store';

import { TasksService, type TasksDeps } from './application/tasks-service';
import { SystemClock, SequentialIds, InMemoryTaskRepo } from './adapters/outbound/in-memory';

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
