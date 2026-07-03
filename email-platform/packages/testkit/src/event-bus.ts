import { EventSchemas, type EventType } from '@email-platform/contracts';

export interface PublishedEvent {
  type: string;
  payload: unknown;
  idempotencyKey: string;
}

export type EventHandler = (payload: unknown) => void | Promise<void>;

/**
 * In-memory event bus fake with idempotent delivery (Doc-1 §12.6) and contract validation.
 * The real adapter is NATS; this fake lets the mail-path chain be unit-tested without infra.
 */
export class FakeEventBus {
  private handlers = new Map<string, EventHandler[]>();
  private seen = new Set<string>();
  readonly published: PublishedEvent[] = [];

  subscribe(type: EventType | string, handler: EventHandler): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }

  async publish(type: EventType | string, payload: unknown, idempotencyKey: string): Promise<void> {
    const schema = EventSchemas[type as EventType];
    if (schema) {
      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        throw new Error(`Event ${type} failed contract validation: ${parsed.error.message}`);
      }
    }
    const dedupe = `${type}:${idempotencyKey}`;
    if (this.seen.has(dedupe)) return; // idempotent: drop duplicate delivery
    this.seen.add(dedupe);
    this.published.push({ type, payload, idempotencyKey });
    for (const h of this.handlers.get(type) ?? []) {
      await h(payload);
    }
  }
}
