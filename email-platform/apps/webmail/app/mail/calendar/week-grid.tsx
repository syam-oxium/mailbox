'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@email-platform/ui';
import { X } from 'lucide-react';
import type { OccurrenceVM } from './calendar-types';
import {
  DAYS_IN_WEEK,
  HOURS_IN_DAY,
  addDays,
  dayFraction,
  formatHourLabel,
  hourInZone,
  isSameDay,
  startOfDay,
  weekDays,
  zoneCityLabel,
} from './date-utils';
import { TimeZonePicker } from './timezone-picker';

/** px height of a single hour row — also the unit for absolute event positioning. */
const HOUR_HEIGHT = 48;
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Event block colour by calendar token — the primary calendar plus the overlay palette. */
const EVENT_COLOR: Record<string, string> = {
  primary: 'border-primary/30 bg-primary/15 hover:bg-primary/25',
  highlight: 'border-highlight/40 bg-highlight/25 hover:bg-highlight/40',
  success: 'border-success/30 bg-success/15 hover:bg-success/25',
  warning: 'border-warning/30 bg-warning/20 hover:bg-warning/30',
  destructive: 'border-destructive/30 bg-destructive/15 hover:bg-destructive/25',
};

interface WeekGridProps {
  weekStart: Date;
  today: Date;
  occurrences: OccurrenceVM[];
  /** Only occurrences whose calendar is visible are passed in — parent filters. */
  selectedEventId: string | null;
  timeZones: string[];
  onSelectEvent: (occ: OccurrenceVM) => void;
  /** Empty-slot click: create a default 30-min event starting at this instant. */
  onCreateAt: (start: Date) => void;
  onAddTimeZone: (zone: string) => void;
  onRemoveTimeZone: (zone: string) => void;
}

interface PositionedOccurrence {
  occ: OccurrenceVM;
  top: number;
  height: number;
}

/**
 * Occurrences whose `[start, end)` interval intersects `day`, split into all-day vs timed. An event is
 * included on every day column it touches — so a midnight-crossing timed event shows on both days and a
 * multi-day all-day event spans each covered column. Timed blocks are clipped to this day's
 * `[00:00, 24:00)` window: a start before this midnight begins the block at the top (0), and an end
 * at/after the next midnight fills the day (24). A single-day event still lands on exactly one column
 * with the same geometry as before.
 */
function layoutDay(
  occurrences: OccurrenceVM[],
  day: Date,
): {
  allDay: OccurrenceVM[];
  timed: PositionedOccurrence[];
} {
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  const allDay: OccurrenceVM[] = [];
  const timed: PositionedOccurrence[] = [];
  for (const occ of occurrences) {
    const start = new Date(occ.start);
    const end = new Date(occ.end);
    // Half-open intersection with the day: touches this column iff it starts before the next midnight
    // and ends after this midnight. (Dates compare by timestamp under ordering operators.)
    if (start >= dayEnd || end <= dayStart) continue;
    if (occ.event.allDay) {
      allDay.push(occ);
      continue;
    }
    // `dayFraction` is relative to an instant's own local day, which is exactly `day` once the value
    // sits inside the window — so clamp the out-of-day edges to 0 / 24 explicitly.
    const topFraction = start <= dayStart ? 0 : dayFraction(start);
    const bottomFraction = end >= dayEnd ? HOURS_IN_DAY : dayFraction(end);
    const top = topFraction * HOUR_HEIGHT;
    const rawHeight = (bottomFraction - topFraction) * HOUR_HEIGHT;
    timed.push({ occ, top, height: Math.max(rawHeight, 18) });
  }
  return { allDay, timed };
}

function formatRange(occ: OccurrenceVM): string {
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  return `${new Date(occ.start).toLocaleTimeString(undefined, opts)} – ${new Date(
    occ.end,
  ).toLocaleTimeString(undefined, opts)}`;
}

/**
 * The Cron-style week grid. Left edge is a per-timezone hour-label gutter (one column per zone, each
 * offset-correct via Intl); then seven day columns (Sun–Sat) with an all-day row on top and an hourly
 * time grid below. Events render as absolutely-positioned blocks; clicking one selects it, clicking an
 * empty slot creates a 30-minute event at that time. A red line marks "now" across today's column.
 */
export function WeekGrid({
  weekStart,
  today,
  occurrences,
  selectedEventId,
  timeZones,
  onSelectEvent,
  onCreateAt,
  onAddTimeZone,
  onRemoveTimeZone,
}: WeekGridProps) {
  const days = weekDays(weekStart);
  const hours = Array.from({ length: HOURS_IN_DAY }, (_, h) => h);
  const [now, setNow] = useState(() => new Date());

  // Keep the current-time indicator live without a heavy interval.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const todayIndex = days.findIndex((d) => isSameDay(d, today));
  const showNowLine = todayIndex >= 0 && isSameDay(now, today);
  const nowTop = dayFraction(now) * HOUR_HEIGHT;

  const scrollRef = useRef<HTMLDivElement>(null);
  // Open on the working day: scroll to ~7 AM on first paint.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 7 * HOUR_HEIGHT;
  }, []);

  /** Turn a click Y within a day column into the instant at that (30-min-snapped) time. */
  const instantFromOffset = (day: Date, offsetY: number): Date => {
    const minutes = Math.floor((offsetY / HOUR_HEIGHT) * 60);
    const snapped = Math.max(0, Math.min(HOURS_IN_DAY * 60 - 30, Math.round(minutes / 30) * 30));
    const start = new Date(day);
    start.setHours(0, snapped, 0, 0);
    return start;
  };

  const gutterCols = timeZones.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Column headers: gutter spacer + weekday/date per day. */}
      <div
        className="grid border-b border-border"
        style={{
          gridTemplateColumns: `repeat(${gutterCols}, 3.5rem) repeat(${DAYS_IN_WEEK}, minmax(0, 1fr))`,
        }}
      >
        {timeZones.map((zone, i) => (
          <div
            key={zone}
            className="flex flex-col items-center justify-center gap-0.5 border-r border-border py-2 text-center"
          >
            {i === 0 ? (
              <TimeZonePicker activeZones={timeZones} onAdd={onAddTimeZone} />
            ) : (
              <button
                type="button"
                aria-label={`Remove ${zoneCityLabel(zone)} time zone`}
                onClick={() => onRemoveTimeZone(zone)}
                className="flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
            <span className="text-[10px] leading-none text-muted-foreground">
              {zoneCityLabel(zone)}
            </span>
          </div>
        ))}
        {days.map((day) => {
          const isToday = isSameDay(day, today);
          return (
            <div
              key={day.toISOString()}
              className="flex flex-col items-center gap-0.5 border-r border-border py-2 text-center last:border-r-0"
            >
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {WEEKDAY_NAMES[day.getDay()]}
              </span>
              <span
                className={cn(
                  'flex size-7 items-center justify-center rounded-full text-sm',
                  isToday ? 'bg-primary font-semibold text-primary-foreground' : 'text-foreground',
                )}
                aria-current={isToday ? 'date' : undefined}
              >
                {day.getDate()}
              </span>
            </div>
          );
        })}
      </div>

      {/* All-day row. */}
      <div
        className="grid border-b border-border bg-card/40"
        style={{
          gridTemplateColumns: `repeat(${gutterCols}, 3.5rem) repeat(${DAYS_IN_WEEK}, minmax(0, 1fr))`,
        }}
      >
        <div
          className="flex items-center justify-end border-r border-border px-1.5 py-1 text-[10px] uppercase tracking-wide text-muted-foreground"
          style={{ gridColumn: `span ${gutterCols} / span ${gutterCols}` }}
        >
          All-day
        </div>
        {days.map((day) => {
          const { allDay } = layoutDay(occurrences, day);
          return (
            <div
              key={day.toISOString()}
              className="min-h-[2rem] space-y-1 border-r border-border p-1 last:border-r-0"
            >
              {allDay.map((occ) => (
                <button
                  key={occ.key}
                  type="button"
                  onClick={() => onSelectEvent(occ)}
                  className={cn(
                    'block w-full truncate rounded-md bg-highlight/50 px-1.5 py-0.5 text-left text-[11px] font-medium text-highlight-foreground transition-colors hover:bg-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selectedEventId === occ.event.id && 'ring-2 ring-ring',
                  )}
                >
                  {occ.event.title}
                </button>
              ))}
            </div>
          );
        })}
      </div>

      {/* Scrollable hour grid. */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto scrollbar-soft">
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${gutterCols}, 3.5rem) repeat(${DAYS_IN_WEEK}, minmax(0, 1fr))`,
          }}
        >
          {/* One hour-label column per time zone. */}
          {timeZones.map((zone) => (
            <div key={zone} className="border-r border-border">
              {hours.map((h) => {
                // The wall-clock hour in THIS zone for the instant that is local-hour `h` today.
                const localInstant = new Date(weekStart);
                localInstant.setHours(h, 0, 0, 0);
                const zoneHour = hourInZone(localInstant, zone);
                return (
                  <div key={h} className="relative text-right" style={{ height: HOUR_HEIGHT }}>
                    <span className="absolute -top-2 right-1.5 text-[10px] tabular-nums text-muted-foreground">
                      {h === 0 ? '' : formatHourLabel(zoneHour)}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}

          {/* Day columns. */}
          {days.map((day, dayIndex) => {
            const { timed } = layoutDay(occurrences, day);
            return (
              <div
                key={day.toISOString()}
                className="relative border-r border-border last:border-r-0"
              >
                {/* Hour cells — each an empty-slot create target. */}
                {hours.map((h) => {
                  const cellStart = new Date(day);
                  cellStart.setHours(h, 0, 0, 0);
                  return (
                    <button
                      key={h}
                      type="button"
                      aria-label={`Create event at ${cellStart.toLocaleString(undefined, {
                        weekday: 'short',
                        hour: 'numeric',
                      })}`}
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        onCreateAt(
                          instantFromOffset(day, h * HOUR_HEIGHT + (e.clientY - rect.top)),
                        );
                      }}
                      className="block w-full border-b border-border/60 transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
                      style={{ height: HOUR_HEIGHT }}
                    />
                  );
                })}

                {/* Positioned event blocks. Read-only overlay events (from a connected external
                    calendar) render as a non-interactive block in the connection's colour. */}
                {timed.map(({ occ, top, height }) => {
                  const colorClass =
                    EVENT_COLOR[occ.event.color ?? 'primary'] ?? EVENT_COLOR.primary;
                  const base =
                    'absolute inset-x-1 flex flex-col overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight text-foreground shadow-soft transition-colors';
                  const body = (
                    <>
                      <span className="truncate font-medium">{occ.event.title}</span>
                      {height > 28 && (
                        <span className="truncate text-[10px] text-muted-foreground">
                          {formatRange(occ)}
                        </span>
                      )}
                    </>
                  );
                  return occ.event.readOnly ? (
                    <div
                      key={occ.key}
                      className={cn(base, colorClass, 'cursor-default opacity-90')}
                      style={{ top, height }}
                      title="From a connected calendar"
                    >
                      {body}
                    </div>
                  ) : (
                    <button
                      key={occ.key}
                      type="button"
                      onClick={() => onSelectEvent(occ)}
                      className={cn(
                        base,
                        colorClass,
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        selectedEventId === occ.event.id && 'ring-2 ring-ring',
                      )}
                      style={{ top, height }}
                    >
                      {body}
                    </button>
                  );
                })}

                {/* Current-time indicator on today's column. */}
                {showNowLine && dayIndex === todayIndex && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
                    style={{ top: nowTop }}
                    aria-hidden="true"
                    data-testid="now-indicator"
                  >
                    <span className="size-2 -translate-x-1/2 rounded-full bg-destructive" />
                    <span className="h-px flex-1 bg-destructive" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
