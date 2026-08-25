import { randomUUID } from 'node:crypto';
import type { CrmContact, CrmTag } from '../../domain/contact';
import type { Conversation } from '../../domain/conversation';
import type { CrmMessage } from '../../domain/message';
import type { Deal, Pipeline, PipelineStage } from '../../domain/pipeline';
import type { Clock, CrmRepo, EntityRepo, IdGenerator } from '../../ports/outbound/repositories';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/**
 * Collision-resistant ids. The CRM store is durable in every real deployment, and a per-process
 * counter restarts at 1 on boot and overwrites already-persisted records.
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

/** Volatile CrmRepo for demo/local and unit tests. */
export class InMemoryCrmRepo implements CrmRepo {
  readonly contacts: EntityRepo<CrmContact> = new MapRepo<CrmContact>();
  readonly tags: EntityRepo<CrmTag> = new MapRepo<CrmTag>();
  readonly conversations: EntityRepo<Conversation> = new MapRepo<Conversation>();
  readonly messages: EntityRepo<CrmMessage> = new MapRepo<CrmMessage>();
  readonly pipelines: EntityRepo<Pipeline> = new MapRepo<Pipeline>();
  readonly stages: EntityRepo<PipelineStage> = new MapRepo<PipelineStage>();
  readonly deals: EntityRepo<Deal> = new MapRepo<Deal>();
}
