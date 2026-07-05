'use client';

import { useState, type JSX } from 'react';
import { cn } from '@email-platform/ui';
import { Popover, PopoverContent, PopoverTrigger } from '@email-platform/ui/popover';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, addMonths, isSameDay, startOfWeek } from './date-utils';
import { formatDateLabel, parseDateInput, toDateInputParts } from './time-format';

/**
 * Flat/modern date picker for the event editor's date field, replacing the native `<input
 * type="date">`. Controlled: it renders a trigger button showing the human-formatted `value` and,
 * on click, a popover month calendar that borrows mini-month's visual language (Su–Sa grid, primary
 * token on the selected day, a soft ring on today, muted out-of-month days). Picking a day emits the
 * chosen `YYYY-MM-DD` via `onChange` and closes the popover. All date math is plain calendar math —
 * `value` is treated as a timezone-free calendar date.
 */

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export interface DatePickerProps {
  /** The selected day as `YYYY-MM-DD`. */
  value: string;
  onChange: (next: string) => void;
  ariaLabel?: string;
}

/** Local-midnight Date for a `YYYY-MM-DD` value, falling back to today when it cannot be parsed. */
function toDate(value: string): Date {
  const parts = parseDateInput(value);
  if (!parts) return new Date();
  return new Date(parts.year, parts.month - 1, parts.day);
}

/** The six-week (42-cell) grid of local-midnight days that fully contains `monthAnchor`'s month. */
function monthGrid(monthAnchor: Date): Date[] {
  const first = new Date(monthAnchor.getFullYear(), monthAnchor.getMonth(), 1);
  const gridStart = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
}

export function DatePicker({ value, onChange, ariaLabel }: DatePickerProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const selected = toDate(value);
  // The visible month pages independently of the selected value; reseed it whenever the popover opens.
  const [monthAnchor, setMonthAnchor] = useState(
    () => new Date(selected.getFullYear(), selected.getMonth(), 1),
  );

  const today = new Date();
  const cells = monthGrid(monthAnchor);
  const monthLabel = monthAnchor.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const pick = (day: Date) => {
    onChange(toDateInputParts(day.getFullYear(), day.getMonth() + 1, day.getDate()));
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Realign the displayed month to the selected value each time we open.
        if (next) setMonthAnchor(new Date(selected.getFullYear(), selected.getMonth(), 1));
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel ?? 'Pick date'}
          className="inline-flex items-center gap-2 rounded-lg border border-input bg-card px-3 py-1.5 text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
          {formatDateLabel(value)}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <div className="select-none">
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

          <div className="grid grid-cols-7 gap-y-1 text-center">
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
                  onClick={() => pick(day)}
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

          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={() => pick(today)}
              className="rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Today
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
