import type { NotificationPrefs } from '../../domain/preferences';
import type { NotificationEvent } from '../../domain/events';

/** Durable per-account preference storage. */
export interface PrefsRepo {
  get(email: string): Promise<NotificationPrefs | null>;
  put(prefs: NotificationPrefs): Promise<void>;
}

/**
 * The fan-out hub. In-process today (one webmail node); a NATS/Redis adapter is a drop-in swap when
 * the app runs multi-node, because publishers and the SSE transport only touch this interface.
 */
export interface NotificationBus {
  publish(event: NotificationEvent): void;
  /** Subscribe to every published event. Returns an unsubscribe function. */
  subscribe(listener: (event: NotificationEvent) => void): () => void;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}
