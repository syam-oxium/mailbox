import { randomUUID } from 'node:crypto';
import type { Clock, IdGenerator } from '../../ports/outbound/external-ports';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/**
 * Durable, collision-resistant ids (UUID). Never use a sequential counter for persisted records —
 * it resets on restart and collides with already-stored ids.
 */
export class RandomIds implements IdGenerator {
  next(prefix = 'id'): string {
    return `${prefix}-${randomUUID()}`;
  }
}
