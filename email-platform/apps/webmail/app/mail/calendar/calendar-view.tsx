'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarPlus, Video, X } from 'lucide-react';
import type {
  CalendarConnectionVM,
  CalendarNoticeVM,
  CalendarVM,
  EventVM,
  OccurrenceVM,
  ProviderStatusVM,
} from './calendar-types';
import { addDays, browserTimeZone, parseDateParam, startOfWeek, toDateParam } from './date-utils';
import { CalendarHeader } from './calendar-header';
import { MiniMonth } from './mini-month';
import { CalendarList } from './calendar-list';
import { CalendarConnections } from './calendar-connections';
import { CalendarNotice } from './calendar-notice';
import { WeekGrid } from './week-grid';
import { EventEditor } from './event-editor';
import { createEvent, deleteEvent, sendInvite, updateEvent } from './actions';

export type ViewMode = 'day' | 'week' | 'month';

/**
 * A meeting link handed off by Meet's "Schedule on the calendar" (`?meet=<code>`, validated
 * server-side). While armed, clicking an empty slot creates the event WITH the meeting attached
 * (title, join link in the description, conferencing URL) — the Meet-style scheduling flow.
 */
export interface MeetPrefill {
  code: string;
  title?: string;
  url: string;
}

interface CalendarViewProps {
  /** `YYYY-MM-DD` local start (Sunday) of the visible week, from the server. */
  weekStartIso: string;
  /** `YYYY-MM-DD` for "today" — computed on the server so nav math agrees. */
  todayIso: string;
  occurrences: OccurrenceVM[];
  calendars: CalendarVM[];
  /** Connected external calendars (Google / Outlook), shown in the left rail. */
  connections: CalendarConnectionVM[];
  /** Providers this deployment offers and whether each is credential-configured. */
  providers: ProviderStatusVM[];
  /** Optional banner shown after returning from the connect flow. */
  notice?: CalendarNoticeVM | null;
  /** Optional Meet hand-off: schedule this meeting by clicking a slot. */
  meetPrefill?: MeetPrefill | null;
}

/** Default length of an event created by clicking an empty slot. */
const DEFAULT_EVENT_MINUTES = 30;

/** "Month YYYY" (or "Month–Month YYYY" when a week straddles two months) for the header title. */
function weekTitle(weekStart: Date): string {
  const weekEnd = addDays(weekStart, 6);
  const startMonth = weekStart.toLocaleDateString(undefined, { month: 'long' });
  const year = weekEnd.getFullYear();
  if (weekStart.getMonth() === weekEnd.getMonth()) return `${startMonth} ${year}`;
  const endMonth = weekEnd.toLocaleDateString(undefined, { month: 'long' });
  return `${startMonth} – ${endMonth} ${year}`;
}

/**
 * Client shell that owns all calendar view state: the visible week (mirrored to the `?week=` param so
 * the server re-windows and refetches), the view mode, which event is selected, the visible calendar
 * set, and the stack of time zones shown in the grid gutter. It composes the left rail, the header +
 * week grid, and the right editor pane, and wires mutations through the server actions.
 */
export function CalendarView({
  weekStartIso,
  todayIso,
  occurrences,
  calendars,
  connections,
  providers,
  notice,
  meetPrefill,
}: CalendarViewProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const today = useMemo(() => parseDateParam(todayIso, new Date()), [todayIso]);
  const weekStart = useMemo(
    () => startOfWeek(parseDateParam(weekStartIso, today)),
    [weekStartIso, today],
  );

  const [view, setView] = useState<ViewMode>('week');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [visibleCalendarIds, setVisibleCalendarIds] = useState<string[]>(() => [
    ...calendars.map((c) => c.id),
    ...connections.map((c) => c.calendarId),
  ]);
  const [timeZones, setTimeZones] = useState<string[]>(() => [browserTimeZone()]);

  const visibleOccurrences = useMemo(
    () => occurrences.filter((occ) => visibleCalendarIds.includes(occ.event.calendarId)),
    [occurrences, visibleCalendarIds],
  );

  const selectedOccurrence = useMemo(
    () => occurrences.find((occ) => occ.event.id === selectedEventId) ?? null,
    [occurrences, selectedEventId],
  );

  /** Navigate the server-rendered window to the week containing `dateParam`. */
  const goToWeek = (dateParam: string) => {
    startTransition(() => router.push(`/mail/calendar?week=${dateParam}`));
  };
  const goToday = () => goToWeek(toDateParam(today));
  const goPrev = () => goToWeek(toDateParam(addDays(weekStart, -7)));
  const goNext = () => goToWeek(toDateParam(addDays(weekStart, 7)));

  const toggleCalendar = (id: string) =>
    setVisibleCalendarIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const addTimeZone = (zone: string) =>
    setTimeZones((zones) => (zones.includes(zone) ? zones : [...zones, zone]));
  const removeTimeZone = (zone: string) =>
    setTimeZones((zones) => (zones.length > 1 ? zones.filter((z) => z !== zone) : zones));

  // The Meet hand-off is one-shot: consumed by the first slot click (or dismissed). Local state so
  // the banner disappears immediately; the URL param is cleared alongside so a refresh stays clean.
  const [pendingMeet, setPendingMeet] = useState<MeetPrefill | null>(meetPrefill ?? null);

  /** Drop the armed Meet prefill and clean `?meet=` off the URL (keeps the visible week). */
  const clearMeetPrefill = () => {
    setPendingMeet(null);
    startTransition(() => router.replace(`/mail/calendar?week=${weekStartIso}`));
  };

  /** Empty-slot click → create an event there (a Meet hand-off attaches the meeting), select it. */
  const onCreateAt = (start: Date) => {
    const end = new Date(start.getTime() + DEFAULT_EVENT_MINUTES * 60 * 1000);
    const meet = pendingMeet;
    if (meet) setPendingMeet(null);
    startTransition(async () => {
      const result = await createEvent({
        summary: meet ? (meet.title ?? 'Meeting') : 'New event',
        start: start.toISOString(),
        end: end.toISOString(),
        ...(meet ? { description: `Join the meeting: ${meet.url}`, conferencing: meet.url } : {}),
      });
      if (result.ok && result.id) setSelectedEventId(result.id);
      if (meet) {
        // Consume the hand-off: the meeting is scheduled; a second click makes plain events again.
        router.replace(`/mail/calendar?week=${weekStartIso}`);
      }
      router.refresh();
    });
  };

  const onSave = (patch: Partial<EventVM>, scope?: 'single' | 'all') => {
    if (!selectedOccurrence) return;
    const occurrenceStart = selectedOccurrence.start;
    startTransition(async () => {
      await updateEvent(
        selectedOccurrence.event.id,
        {
          ...(patch.title !== undefined ? { summary: patch.title } : {}),
          ...(patch.start !== undefined ? { start: patch.start } : {}),
          ...(patch.end !== undefined ? { end: patch.end } : {}),
          ...(patch.allDay !== undefined ? { allDay: patch.allDay } : {}),
          ...(patch.location !== undefined ? { location: patch.location } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.rrule !== undefined ? { rrule: patch.rrule } : {}),
          ...(patch.attendees !== undefined
            ? { attendees: patch.attendees.map((a) => a.email) }
            : {}),
          ...(patch.reminderMinutes !== undefined
            ? { reminderMinutes: patch.reminderMinutes }
            : {}),
        },
        scope ?? 'all',
        scope === 'single' ? occurrenceStart : undefined,
      );
      router.refresh();
    });
  };

  const onDelete = (scope?: 'single' | 'all') => {
    if (!selectedOccurrence) return;
    const occurrenceStart = selectedOccurrence.start;
    const eventId = selectedOccurrence.event.id;
    startTransition(async () => {
      await deleteEvent(eventId, scope ?? 'all', scope === 'single' ? occurrenceStart : undefined);
      setSelectedEventId(null);
      router.refresh();
    });
  };

  const onSendInvite = () => {
    if (!selectedOccurrence) return;
    const eventId = selectedOccurrence.event.id;
    startTransition(async () => {
      await sendInvite(eventId);
      router.refresh();
    });
  };

  return (
    <div className="flex h-full min-h-0 bg-background">
      {/* LEFT rail: mini-month + calendar list. */}
      <aside className="hidden w-64 shrink-0 flex-col gap-6 overflow-auto border-r border-border p-4 scrollbar-soft lg:flex">
        <MiniMonth selectedWeekStart={weekStart} today={today} onSelectDay={goToWeek} />
        <CalendarList
          calendars={calendars}
          visibleIds={visibleCalendarIds}
          onToggle={toggleCalendar}
        />
        <CalendarConnections
          connections={connections}
          providers={providers}
          visibleIds={visibleCalendarIds}
          onToggle={toggleCalendar}
        />
      </aside>

      {/* CENTER: header + week grid (or a soft placeholder for Day/Month). */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {notice && <CalendarNotice notice={notice} />}
        {pendingMeet && (
          <div className="flex items-center gap-2.5 border-b border-border bg-primary/10 px-4 py-2 text-sm">
            <Video className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <p className="min-w-0 flex-1 truncate">
              Scheduling{' '}
              <span className="font-medium">
                {pendingMeet.title ?? `meeting ${pendingMeet.code}`}
              </span>{' '}
              — click a time slot to add it with the join link attached.
            </p>
            <button
              type="button"
              aria-label="Cancel scheduling this meeting"
              onClick={clearMeetPrefill}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
        <CalendarHeader
          title={weekTitle(weekStart)}
          view={view}
          onViewChange={setView}
          onToday={goToday}
          onPrev={goPrev}
          onNext={goNext}
        />
        {view === 'week' ? (
          <WeekGrid
            weekStart={weekStart}
            today={today}
            occurrences={visibleOccurrences}
            selectedEventId={selectedEventId}
            timeZones={timeZones}
            onSelectEvent={(occ) => {
              // External overlay events are read-only — clicking one does not open the editor.
              if (!occ.event.readOnly) setSelectedEventId(occ.event.id);
            }}
            onCreateAt={onCreateAt}
            onAddTimeZone={addTimeZone}
            onRemoveTimeZone={removeTimeZone}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 text-center">
            <p className="font-serif text-xl">{view === 'day' ? 'Day' : 'Month'} view</p>
            <p className="text-sm text-muted-foreground">
              Coming soon — switch back to Week to plan your time.
            </p>
          </div>
        )}
      </div>

      {/* RIGHT: the event editor, or a quiet empty panel. */}
      <aside className="hidden w-80 shrink-0 flex-col overflow-auto border-l border-border scrollbar-soft xl:flex">
        {selectedOccurrence ? (
          <EventEditor
            event={selectedOccurrence.event}
            timeZones={timeZones}
            onSave={onSave}
            onDelete={onDelete}
            onClose={() => setSelectedEventId(null)}
            onSendInvite={onSendInvite}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
            <CalendarPlus className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">No event selected</p>
            <p className="text-xs text-muted-foreground">
              Click an event to edit it, or click an empty slot to create a new one.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
