import {
  defaultPrefs,
  mayPromptOnLogin,
  normalizeEmail,
  normalizePrefs,
  withCategories,
  withChoice,
  type NotificationCategories,
  type NotificationPrefs,
  type PromptChoice,
} from '../domain/preferences';
import { deliverableTo, type NotificationEvent, type NotificationKind } from '../domain/events';
import type { Clock, IdGenerator, NotificationBus, PrefsRepo } from '../ports/outbound/ports';

export interface NotificationsDeps {
  prefs: PrefsRepo;
  bus: NotificationBus;
  clock: Clock;
  ids: IdGenerator;
}

/** What a publisher supplies; the service stamps id/ts and normalizes recipients. */
export interface PublishInput {
  kind: NotificationKind;
  recipients: readonly string[];
  title: string;
  body: string;
  href: string;
  /** Collapse key. Defaults to the kind, which is rarely what you want — pass a per-subject key. */
  tag?: string;
}

/**
 * Browser-notification fan-out and per-account preferences (CAP-NTF).
 *
 * Publishers (a mail arriving, a huddle starting, someone being invited) call `publish` with the
 * recipients they already know. Transports call `subscribeFor(email, …)`, which re-checks recipiency
 * AND the user's category preferences on every event — authorization lives here, not in the caller,
 * so a new transport cannot accidentally leak an event to the wrong browser.
 */
export class NotificationsService {
  constructor(private readonly deps: NotificationsDeps) {}

  /** A user's preferences, defaulted (and not persisted) when they have never answered the prompt. */
  async getPrefs(email: string): Promise<NotificationPrefs> {
    const stored = await this.deps.prefs.get(email);
    if (!stored) return defaultPrefs(email, this.deps.clock.now());
    return normalizePrefs({ ...stored, email }, this.deps.clock.now());
  }

  /**
   * Whether the login prompt may be shown for the session that began at `sessionIssuedAt` (epoch
   * ms). Suppressed by "Don't ask again", and by any answer already given during this session — so
   * "Not now" survives a page reload instead of re-opening on the next navigation. The client
   * additionally requires the live browser permission to still be undecided.
   */
  async shouldPrompt(email: string, sessionIssuedAt: number): Promise<boolean> {
    return mayPromptOnLogin(await this.getPrefs(email), sessionIssuedAt);
  }

  /** Persist the user's answer to the login prompt. */
  async recordChoice(email: string, choice: PromptChoice): Promise<NotificationPrefs> {
    const next = withChoice(await this.getPrefs(email), choice, this.deps.clock.now());
    await this.deps.prefs.put(next);
    return next;
  }

  /** Persist a category toggle from the settings page. */
  async setCategories(
    email: string,
    patch: Partial<NotificationCategories>,
  ): Promise<NotificationPrefs> {
    const next = withCategories(await this.getPrefs(email), patch, this.deps.clock.now());
    await this.deps.prefs.put(next);
    return next;
  }

  /**
   * Fan an event out to its recipients. Recipients are normalized and de-duplicated; an event with
   * no recipients is dropped rather than published (nothing could receive it, and publishing one
   * would only burn subscriber work).
   */
  publish(input: PublishInput): NotificationEvent | null {
    const recipients = [...new Set(input.recipients.map(normalizeEmail))].filter(Boolean);
    if (recipients.length === 0) return null;
    const event: NotificationEvent = {
      id: this.deps.ids.next('ntf'),
      kind: input.kind,
      ts: this.deps.clock.now().toISOString(),
      recipients,
      title: input.title,
      body: input.body,
      href: input.href,
      tag: input.tag ?? input.kind,
    };
    this.deps.bus.publish(event);
    return event;
  }

  /**
   * Subscribe one user's transport. The listener only ever sees events addressed to `email` and
   * permitted by their current preferences — re-read per event, so toggling a category off takes
   * effect on the next event without reconnecting. A preference read failure drops that event for
   * this subscriber rather than tearing the stream down or leaking an unauthorized one.
   */
  subscribeFor(email: string, listener: (event: NotificationEvent) => void): () => void {
    const me = normalizeEmail(email);
    return this.deps.bus.subscribe((event) => {
      void this.getPrefs(me)
        .then((prefs) => {
          if (deliverableTo(event, me, prefs)) listener(event);
        })
        .catch(() => {
          // Fail closed: no notification is better than an unauthorized one.
        });
    });
  }
}
