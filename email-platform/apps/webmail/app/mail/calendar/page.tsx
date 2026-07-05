import { platform, ensureSeeded } from '@app/lib/platform';
import type { Occurrence } from '@email-platform/calendar';
import { CalendarView } from './calendar-view';
import type { CalendarVM, EventVM, OccurrenceVM } from './calendar-types';
import { addDays, parseDateParam, startOfWeek, toDateParam } from './date-utils';

export const dynamic = 'force-dynamic';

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
export default async function CalendarPage(props: { searchParams?: Promise<{ week?: string }> }) {
  const searchParams = await props.searchParams;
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

  return (
    <CalendarView
      weekStartIso={toDateParam(weekStart)}
      todayIso={toDateParam(now)}
      occurrences={occurrences.map(toOccurrenceVM)}
      calendars={calendars}
    />
  );
}
