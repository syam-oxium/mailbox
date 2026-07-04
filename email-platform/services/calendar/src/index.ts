export * from './domain/recurrence';
export * from './domain/icalendar';
export * from './domain/caldav-sync';
export * from './domain/freebusy';
export * from './domain/access';
export * from './domain/event';
export * from './application/calendar-service';
export type {
  CalendarRepo,
  Clock,
  IdGenerator,
  NotificationPort,
  ImipPort,
} from './ports/outbound/ports';
export {
  SystemClock,
  SequentialIds,
  InMemoryCalendarRepo,
  CapturingNotifications,
  CapturingImip,
} from './adapters/outbound/in-memory';
export { FileCalendarRepo } from './adapters/outbound/file-store';

import {
  CalendarService,
  type CalendarDeps,
  type CalendarPolicy,
} from './application/calendar-service';
import {
  SystemClock,
  SequentialIds,
  InMemoryCalendarRepo,
  CapturingNotifications,
  CapturingImip,
} from './adapters/outbound/in-memory';

const DEFAULT_POLICY: CalendarPolicy = {
  externalSharingAllowed: true,
  resourceBookingAllowed: true,
};

export function createCalendar(overrides: Partial<CalendarDeps> = {}): {
  service: CalendarService;
  repo: InMemoryCalendarRepo;
  notifications: CapturingNotifications;
  imip: CapturingImip;
} {
  const repo = (overrides.repo as InMemoryCalendarRepo) ?? new InMemoryCalendarRepo();
  const notifications =
    (overrides.notifications as CapturingNotifications) ?? new CapturingNotifications();
  const imip = (overrides.imip as CapturingImip) ?? new CapturingImip();
  const deps: CalendarDeps = {
    repo,
    notifications,
    imip,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
    policy: overrides.policy ?? DEFAULT_POLICY,
  };
  return { service: new CalendarService(deps), repo, notifications, imip };
}
