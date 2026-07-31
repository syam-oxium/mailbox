'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, cn } from '@email-platform/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, addMonths, isSameDay, startOfWeek } from '../../calendar/date-utils';
import {
  formatDateLabel,
  formatTime12h,
  parseTimeInput,
  toDateInputParts,
} from '../../calendar/time-format';

/**
 * The picker the composer opens for the "/calendar" slash command: a month grid plus an optional
 * free-text time ("2pm", "14:30"). Confirming emits a {@link CalendarMentionPick} — the composer
 * inserts the human-readable `📅` label at the caret and attaches the machine-readable ref to the
 * draft, so sending creates the calendar event + email reminder server-side. Dismisses on Escape /
 * outside click like the attach menu.
 */

export interface CalendarMentionPick {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  /** Local `HH:MM` 24-hour time, or null for an all-day date. */
  time: string | null;
  /** The human-readable label the composer inserts inline, e.g. "Fri, 8 Aug 2026, 2:00 PM". */
  label: string;
}

/** The label shown in chat and on the draft chip for a picked date (+ optional time). */
export function calendarMentionLabel(date: string, time: string | null): string {
  return time ? `${formatDateLabel(date)}, ${formatTime12h(time)}` : formatDateLabel(date);
}

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** The six-week (42-cell) grid of local-midnight days that fully contains `monthAnchor`'s month. */
function monthGrid(monthAnchor: Date): Date[] {
  const first = new Date(monthAnchor.getFullYear(), monthAnchor.getMonth(), 1);
  const gridStart = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
}

export interface CalendarMentionPopoverProps {
  onPick: (pick: CalendarMentionPick) => void;
  onClose: () => void;
}

export function CalendarMentionPopover({ onPick, onClose }: CalendarMentionPopoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const today = new Date();
  const [selected, setSelected] = useState<Date>(today);
  const [monthAnchor, setMonthAnchor] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [timeText, setTimeText] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    // Defer so the interaction that opened the picker doesn't immediately close it.
    const t = setTimeout(() => document.addEventListener('mousedown', onDown), 0);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
    };
  }, [onClose]);

  const cells = monthGrid(monthAnchor);
  const monthLabel = monthAnchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const dateValue = toDateInputParts(
    selected.getFullYear(),
    selected.getMonth() + 1,
    selected.getDate(),
  );
  const parsedTime = parseTimeInput(timeText);
  const timeInvalid = timeText.trim() !== '' && parsedTime === null;

  const confirm = () => {
    if (timeInvalid) return;
    onPick({
      date: dateValue,
      time: parsedTime,
      label: calendarMentionLabel(dateValue, parsedTime),
    });
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Pick a date to mention"
      className="absolute bottom-full left-0 z-30 mb-2 w-72 rounded-2xl border border-border bg-popover p-3 shadow-lg"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium">{monthLabel}</p>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonthAnchor((m) => addMonths(m, -1))}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonthAnchor((m) => addMonths(m, 1))}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid select-none grid-cols-7 gap-y-1 text-center">
        {WEEKDAY_INITIALS.map((label, i) => (
          <span key={i} className="text-[11px] font-medium text-muted-foreground">
            {label}
          </span>
        ))}
        {cells.map((day) => {
          const inMonth = day.getMonth() === monthAnchor.getMonth();
          const isToday = isSameDay(day, today);
          const isSelected = isSameDay(day, selected);
          return (
            <button
              key={day.toISOString()}
              type="button"
              aria-label={day.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
              aria-pressed={isSelected}
              onClick={() => setSelected(day)}
              className={cn(
                'mx-auto flex size-8 items-center justify-center rounded-full text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                !inMonth && 'text-muted-foreground/50',
                inMonth && !isSelected && 'text-foreground',
                isToday && !isSelected && 'ring-1 ring-inset ring-ring',
                isSelected && 'bg-primary font-semibold text-primary-foreground',
                !isSelected && 'hover:bg-accent',
              )}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        <label htmlFor="cal-mention-time" className="sr-only">
          Time (optional)
        </label>
        <input
          id="cal-mention-time"
          type="text"
          value={timeText}
          onChange={(e) => setTimeText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              confirm();
            }
          }}
          placeholder="Time — optional, e.g. 2pm"
          className={cn(
            'w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            timeInvalid ? 'border-destructive/60' : 'border-input',
          )}
        />
      </div>

      <p className="mt-2 truncate text-xs text-muted-foreground" aria-live="polite">
        📅 {calendarMentionLabel(dateValue, parsedTime)}
        {parsedTime === null && !timeInvalid ? ' · all day' : ''}
      </p>

      <div className="mt-2 flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={confirm} disabled={timeInvalid}>
          Add date
        </Button>
      </div>
    </div>
  );
}
