import { join } from 'node:path';
import { JsonKeyedStore } from './file-store';
import type { EntityRepo, WorkRepo } from '../../ports/outbound/work-repos';
import type { Project } from '../../domain/work-project';
import type { WorkState } from '../../domain/work-state';
import type { Cycle, WorkLabel, WorkModule } from '../../domain/work-meta';
import type { WorkItem } from '../../domain/work-item';
import type { WorkActivity, WorkComment } from '../../domain/work-collab';

class FileEntityRepo<T extends { id: string }> implements EntityRepo<T> {
  private readonly store: JsonKeyedStore<T>;

  constructor(filePath: string) {
    this.store = new JsonKeyedStore<T>(filePath, (item) => item.id);
  }
  save(item: T): Promise<void> {
    return this.store.put(item);
  }
  get(id: string): Promise<T | null> {
    return this.store.byKey(id);
  }
  list(): Promise<T[]> {
    return this.store.values();
  }
  delete(id: string): Promise<void> {
    return this.store.remove(id);
  }
}

/**
 * SYS-TSK-002 — durable WorkRepo. One JSON file per aggregate under <dir>/work/, each an
 * mtime-aware atomic JsonKeyedStore (same durability contract as FileTaskRepo). Pair with
 * RandomIds — sequential ids collide with persisted records after a restart.
 */
export class FileWorkRepo implements WorkRepo {
  readonly projects: EntityRepo<Project>;
  readonly states: EntityRepo<WorkState>;
  readonly labels: EntityRepo<WorkLabel>;
  readonly cycles: EntityRepo<Cycle>;
  readonly modules: EntityRepo<WorkModule>;
  readonly items: EntityRepo<WorkItem>;
  readonly comments: EntityRepo<WorkComment>;
  readonly activity: EntityRepo<WorkActivity>;

  constructor(dir: string) {
    const base = join(dir, 'work');
    this.projects = new FileEntityRepo<Project>(join(base, 'projects.json'));
    this.states = new FileEntityRepo<WorkState>(join(base, 'states.json'));
    this.labels = new FileEntityRepo<WorkLabel>(join(base, 'labels.json'));
    this.cycles = new FileEntityRepo<Cycle>(join(base, 'cycles.json'));
    this.modules = new FileEntityRepo<WorkModule>(join(base, 'modules.json'));
    this.items = new FileEntityRepo<WorkItem>(join(base, 'items.json'));
    this.comments = new FileEntityRepo<WorkComment>(join(base, 'comments.json'));
    this.activity = new FileEntityRepo<WorkActivity>(join(base, 'activity.json'));
  }
}
