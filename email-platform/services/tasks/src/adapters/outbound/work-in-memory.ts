import { randomUUID } from 'node:crypto';
import type { IdGenerator } from '../../ports/outbound/repositories';
import type { EntityRepo, WorkRepo } from '../../ports/outbound/work-repos';
import type { Project } from '../../domain/work-project';
import type { WorkState } from '../../domain/work-state';
import type { Cycle, WorkLabel, WorkModule } from '../../domain/work-meta';
import type { WorkItem } from '../../domain/work-item';
import type { WorkActivity, WorkComment } from '../../domain/work-collab';

/**
 * Collision-resistant ids for DURABLE stores. SequentialIds restarts at 1 on every process boot
 * and collides with already-persisted records (same failure the mailbox hit) — never use it when
 * a File repo is wired in.
 */
export class RandomIds implements IdGenerator {
  next(prefix: string): string {
    return `${prefix}-${randomUUID()}`;
  }
}

class MapRepo<T extends { id: string }> implements EntityRepo<T> {
  private byId = new Map<string, T>();

  async save(item: T): Promise<void> {
    this.byId.set(item.id, item);
  }
  async get(id: string): Promise<T | null> {
    return this.byId.get(id) ?? null;
  }
  async list(): Promise<T[]> {
    return [...this.byId.values()];
  }
  async delete(id: string): Promise<void> {
    this.byId.delete(id);
  }
}

/** SYS-TSK-002 — volatile WorkRepo for demo/local and unit tests. */
export class InMemoryWorkRepo implements WorkRepo {
  readonly projects: EntityRepo<Project> = new MapRepo<Project>();
  readonly states: EntityRepo<WorkState> = new MapRepo<WorkState>();
  readonly labels: EntityRepo<WorkLabel> = new MapRepo<WorkLabel>();
  readonly cycles: EntityRepo<Cycle> = new MapRepo<Cycle>();
  readonly modules: EntityRepo<WorkModule> = new MapRepo<WorkModule>();
  readonly items: EntityRepo<WorkItem> = new MapRepo<WorkItem>();
  readonly comments: EntityRepo<WorkComment> = new MapRepo<WorkComment>();
  readonly activity: EntityRepo<WorkActivity> = new MapRepo<WorkActivity>();
}
