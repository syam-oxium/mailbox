import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { NotificationPrefs } from '../../domain/preferences';
import { normalizeEmail } from '../../domain/preferences';
import type { NotificationEvent } from '../../domain/events';
import type { Clock, IdGenerator, NotificationBus, PrefsRepo } from '../../ports/outbound/ports';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/**
 * Collision-free ids. Notification ids are short-lived, but they are used as React keys and dedupe
 * keys on the client, so they must never repeat within a session (the platform has been bitten by a
 * counter-based generator colliding with persisted ids before).
 */
export class RandomIds implements IdGenerator {
  next(prefix: string): string {
    return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
}

/** Deterministic ids for tests. */
export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

/** In-memory preference storage (tests / demo profile). */
export class InMemoryPrefsRepo implements PrefsRepo {
  private rows = new Map<string, NotificationPrefs>();

  async get(email: string): Promise<NotificationPrefs | null> {
    return this.rows.get(normalizeEmail(email)) ?? null;
  }

  async put(prefs: NotificationPrefs): Promise<void> {
    this.rows.set(normalizeEmail(prefs.email), { ...prefs });
  }
}

const CHANNEL = 'notification';

/**
 * In-process fan-out hub. Uses an EventEmitter with the listener cap lifted: every open browser tab
 * holds one subscription, so the default cap of 10 would print spurious leak warnings on a busy
 * node. A listener that throws must never break the publish loop for other subscribers.
 */
export class InProcessNotificationBus implements NotificationBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(0);
  }

  publish(event: NotificationEvent): void {
    this.emitter.emit(CHANNEL, event);
  }

  subscribe(listener: (event: NotificationEvent) => void): () => void {
    const wrapped = (event: NotificationEvent): void => {
      try {
        listener(event);
      } catch {
        // One bad subscriber (a closed SSE stream mid-teardown) must not stop the fan-out.
      }
    };
    this.emitter.on(CHANNEL, wrapped);
    return () => {
      this.emitter.off(CHANNEL, wrapped);
    };
  }
}
