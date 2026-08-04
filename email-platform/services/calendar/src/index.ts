export * from './domain/recurrence';
export * from './domain/icalendar';
export * from './domain/caldav-sync';
export * from './domain/freebusy';
export * from './domain/access';
export * from './domain/event';
export * from './domain/external-calendar';
export * from './application/calendar-service';
export * from './application/external-calendar-service';
export type {
  CalendarRepo,
  Clock,
  IdGenerator,
  NotificationPort,
  ImipPort,
} from './ports/outbound/ports';
export {
  ConnectorNotConfiguredError,
  type CalendarConnectionRepo,
  type CalendarConnector,
  type AuthorizeInput,
} from './ports/outbound/external-ports';
export {
  SystemClock,
  SequentialIds,
  RandomIds,
  InMemoryCalendarRepo,
  CapturingNotifications,
  CapturingImip,
} from './adapters/outbound/in-memory';
export { FileCalendarRepo } from './adapters/outbound/file-store';
export { InMemoryConnectionRepo, FileConnectionRepo } from './adapters/outbound/connection-store';
export {
  googleConnector,
  outlookConnector,
  connectorsFromEnv,
  type ConnectorConfig,
} from './adapters/outbound/oauth-connectors';

import {
  CalendarService,
  type CalendarDeps,
  type CalendarPolicy,
} from './application/calendar-service';
import {
  ExternalCalendarService,
  type ExternalCalendarDeps,
} from './application/external-calendar-service';
import {
  SystemClock,
  SequentialIds,
  InMemoryCalendarRepo,
  CapturingNotifications,
  CapturingImip,
} from './adapters/outbound/in-memory';
import { InMemoryConnectionRepo } from './adapters/outbound/connection-store';
import { connectorsFromEnv } from './adapters/outbound/oauth-connectors';
import type { CalendarConnectionRepo } from './ports/outbound/external-ports';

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

/**
 * Wire an {@link ExternalCalendarService}. Connectors default to Google + Outlook built from
 * `process.env` (unconfigured until the deployment supplies client credentials); the connection repo
 * defaults to in-memory. The webmail composition root overrides `repo` (durable) and `connectors`.
 */
export function createExternalCalendar(overrides: Partial<ExternalCalendarDeps> = {}): {
  service: ExternalCalendarService;
  repo: CalendarConnectionRepo;
} {
  const repo = overrides.repo ?? new InMemoryConnectionRepo();
  const deps: ExternalCalendarDeps = {
    repo,
    connectors: overrides.connectors ?? connectorsFromEnv(process.env),
    ids: overrides.ids ?? new SequentialIds(),
    clock: overrides.clock ?? new SystemClock(),
  };
  return { service: new ExternalCalendarService(deps), repo };
}
