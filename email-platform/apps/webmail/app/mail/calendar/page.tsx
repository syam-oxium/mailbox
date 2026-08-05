import { headers } from 'next/headers';
import { platform, ensureSeeded } from '@app/lib/platform';
import { externalOriginFromHeaders } from '@app/lib/request-origin';
import { normalizeMeetingCode } from '@email-platform/huddle';
import type {
  CalendarConnection,
  ExternalCalendarEvent,
  Occurrence,
} from '@email-platform/calendar';
import { CalendarView, type MeetPrefill } from './calendar-view';
import type {
  CalendarConnectionVM,
  CalendarNoticeVM,
  CalendarVM,
  EventVM,
  OccurrenceVM,
  ProviderStatusVM,
} from './calendar-types';
import { addDays, parseDateParam, startOfWeek, toDateParam } from './date-utils';

export const dynamic = 'force-dynamic';

interface CalendarSearchParams {
  week?: string;
  calendarConnected?: string;
  calendarError?: string;
  provider?: string;
  /** A meeting code handed off by Meet's "Schedule on the calendar" — arms slot-click prefill. */
  meet?: string;
}

/**
 * Resolve the `?meet=<code>` hand-off from the Meet home into a slot-click prefill: the meeting
 * must actually exist (a stale/garbage param is silently ignored) and the prefill carries the
 * guest-capable share URL so the created event's conferencing link works for outside attendees.
 */
async function toMeetPrefill(sp?: CalendarSearchParams): Promise<MeetPrefill | null> {
  const code = sp?.meet ? normalizeMeetingCode(sp.meet) : null;
  if (!code) return null;
  const meeting = await platform.meetings.getByCode(code);
  if (!meeting) return null;
  return {
    code,
    title: meeting.title,
    url: `${externalOriginFromHeaders(headers())}/meet/${code}`,
  };
}

const PROVIDER_LABEL: Record<string, string> = {
  google: 'Google Calendar',
  outlook: 'Outlook Calendar',
};

const CONNECT_ERROR_TEXT: Record<string, (label: string) => string> = {
  not_configured: (label) => `${label} isn’t set up on this server yet.`,
  declined: () => 'Connection cancelled.',
  state_mismatch: () => 'Couldn’t verify the connection — please try again.',
  connect_failed: (label) => `Couldn’t connect ${label}. Please try again.`,
  unknown_provider: () => 'Unknown calendar provider.',
};

/** Turn the connect flow's return params into a one-off banner, or null when there's nothing to say. */
function toNotice(sp?: CalendarSearchParams): CalendarNoticeVM | null {
  if (sp?.calendarConnected) {
    const label = PROVIDER_LABEL[sp.calendarConnected] ?? 'Calendar';
    return { kind: 'success', text: `${label} connected.` };
  }
  if (sp?.calendarError) {
    const label = (sp.provider && PROVIDER_LABEL[sp.provider]) ?? 'That calendar';
    const build = CONNECT_ERROR_TEXT[sp.calendarError];
    return {
      kind: 'error',
      text: build ? build(label) : 'Something went wrong connecting your calendar.',
    };
  }
  return null;
}

/** A connected external calendar → its rail view-model (OAuth tokens are never included). */
function toConnectionVM(c: CalendarConnection): CalendarConnectionVM {
  return {
    calendarId: `ext:${c.id}`,
    connectionId: c.id,
    provider: c.provider,
    accountEmail: c.accountEmail,
    displayName: c.displayName,
    color: c.color,
    status: c.status,
    error: c.error,
  };
}

/** A read-only external event → an OccurrenceVM tagged with its connection's calendar id + colour. */
function toExternalOccurrenceVM(e: ExternalCalendarEvent, color: string): OccurrenceVM {
  const calendarId = `ext:${e.connectionId}`;
  const event: EventVM = {
    id: `${calendarId}:${e.uid}`,
    title: e.title,
    start: e.start.toISOString(),
    end: e.end.toISOString(),
    allDay: e.allDay,
    location: e.location,
    rrule: null,
    attendees: [],
    reminderMinutes: [],
    calendarId,
    readOnly: true,
    color,
  };
  return { key: `${event.id}-${event.start}`, start: event.start, end: event.end, event };
}

/** Flatten a service Occurrence into the serializable VM the client grid + editor consume. */
function toOccurrenceVM(occ: Occurrence): OccurrenceVM {
  const e = occ.event;
  const event: EventVM = {
    id: e.id,
    title: e.summary,
    start: e.start.toISOString(),
    end: e.end.toISOString(),
    allDay: e.allDay ?? false,
    location: e.location,
    description: e.description,
    rrule: e.rrule ?? null,
    attendees: e.attendees.map((a) => ({ email: a.email, partstat: a.partstat })),
    reminderMinutes: e.reminderMinutes,
    calendarId: e.calendarId,
    organizer: e.organizer,
  };
  return {
    key: `${e.id}-${occ.start.toISOString()}`,
    start: occ.start.toISOString(),
    end: occ.end.toISOString(),
    event,
  };
}

/**
 * Calendar shell (server). Computes the visible week window (Sun–Sat) — driven by the optional
 * `?week=YYYY-MM-DD` param so week navigation re-fetches — expands occurrences for it, and hands the
 * serialized payload to the client view. `force-dynamic` keeps it per-request (auth + now-relative).
 */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams?: CalendarSearchParams;
}) {
  await ensureSeeded();

  const now = new Date();
  const anchor = parseDateParam(searchParams?.week, now);
  const weekStart = startOfWeek(anchor);
  const weekEnd = addDays(weekStart, 7);

  const occurrences = await platform.calendar.occurrencesInRange(
    platform.calendarId,
    weekStart,
    weekEnd,
  );

  const calendars: CalendarVM[] = [
    { id: platform.calendarId, name: platform.owner, color: 'primary' },
  ];

  // External calendar connections (Google / Outlook) + their read-only overlay events for this week.
  const connections = await platform.externalCalendar.listConnections(platform.owner);
  const colorById = new Map(connections.map((c) => [c.id, c.color]));
  const externalEvents = await platform.externalCalendar.overlayEvents({
    ownerEmail: platform.owner,
    from: weekStart,
    to: weekEnd,
  });
  const externalOccurrences = externalEvents.map((e) =>
    toExternalOccurrenceVM(e, colorById.get(e.connectionId) ?? 'highlight'),
  );
  const providers: ProviderStatusVM[] = platform.externalCalendar.providers();

  return (
    <CalendarView
      weekStartIso={toDateParam(weekStart)}
      todayIso={toDateParam(now)}
      occurrences={[...occurrences.map(toOccurrenceVM), ...externalOccurrences]}
      calendars={calendars}
      connections={connections.map(toConnectionVM)}
      providers={providers}
      notice={toNotice(searchParams)}
      meetPrefill={await toMeetPrefill(searchParams)}
    />
  );
}
