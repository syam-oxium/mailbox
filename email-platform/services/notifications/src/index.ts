export * from './domain/preferences';
export * from './domain/events';
export type { Clock, IdGenerator, NotificationBus, PrefsRepo } from './ports/outbound/ports';
export {
  InMemoryPrefsRepo,
  InProcessNotificationBus,
  RandomIds,
  SequentialIds,
  SystemClock,
} from './adapters/outbound/in-memory';
export { FilePrefsRepo } from './adapters/outbound/file-store';
export {
  NotificationsService,
  type NotificationsDeps,
  type PublishInput,
} from './application/notifications-service';

import { NotificationsService, type NotificationsDeps } from './application/notifications-service';
import {
  InMemoryPrefsRepo,
  InProcessNotificationBus,
  RandomIds,
  SystemClock,
} from './adapters/outbound/in-memory';

/** In-memory defaults for tests/demo; production overrides `prefs` with the file-backed repo. */
export function createNotifications(overrides: Partial<NotificationsDeps> = {}): {
  service: NotificationsService;
  deps: NotificationsDeps;
} {
  const deps: NotificationsDeps = {
    prefs: overrides.prefs ?? new InMemoryPrefsRepo(),
    bus: overrides.bus ?? new InProcessNotificationBus(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
  };
  return { service: new NotificationsService(deps), deps };
}
