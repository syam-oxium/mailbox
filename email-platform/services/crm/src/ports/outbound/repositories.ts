import type { CrmContact, CrmTag } from '../../domain/contact';
import type { Conversation } from '../../domain/conversation';
import type { CrmMessage } from '../../domain/message';
import type { Deal, Pipeline, PipelineStage } from '../../domain/pipeline';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

/** One keyed collection. Same shape the tasks module uses for its work aggregates. */
export interface EntityRepo<T extends { id: string }> {
  save(item: T): Promise<void>;
  get(id: string): Promise<T | null>;
  list(): Promise<T[]>;
  delete(id: string): Promise<void>;
}

/** Every durable CRM collection, one repo each. */
export interface CrmRepo {
  readonly contacts: EntityRepo<CrmContact>;
  readonly tags: EntityRepo<CrmTag>;
  readonly conversations: EntityRepo<Conversation>;
  readonly messages: EntityRepo<CrmMessage>;
  readonly pipelines: EntityRepo<Pipeline>;
  readonly stages: EntityRepo<PipelineStage>;
  readonly deals: EntityRepo<Deal>;
}
