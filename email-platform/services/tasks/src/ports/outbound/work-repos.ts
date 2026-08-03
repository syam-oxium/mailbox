import type { Project } from '../../domain/work-project';
import type { WorkState } from '../../domain/work-state';
import type { Cycle, WorkLabel, WorkModule } from '../../domain/work-meta';
import type { WorkItem } from '../../domain/work-item';
import type { WorkActivity, WorkComment } from '../../domain/work-collab';

/** Minimal keyed CRUD every work aggregate shares; filtering happens in the service layer. */
export interface EntityRepo<T extends { id: string }> {
  save(item: T): Promise<void>;
  get(id: string): Promise<T | null>;
  list(): Promise<T[]>;
  delete(id: string): Promise<void>;
}

/** SYS-TSK-002 — one store per aggregate, all behind a single injected port. */
export interface WorkRepo {
  projects: EntityRepo<Project>;
  states: EntityRepo<WorkState>;
  labels: EntityRepo<WorkLabel>;
  cycles: EntityRepo<Cycle>;
  modules: EntityRepo<WorkModule>;
  items: EntityRepo<WorkItem>;
  comments: EntityRepo<WorkComment>;
  activity: EntityRepo<WorkActivity>;
}
