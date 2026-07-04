'use client';

import { useState } from 'react';
import { cn } from '@email-platform/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, addMonths, isSameDay, startOfWeek, toDateParam } from './date-utils';

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

interface MiniMonthProps {
  /** The week currently shown in the main grid — its days are highlighted as the active week. */
  selectedWeekStart: Date;
  today: Date;
  /** Navigate the main view to the week containing the clicked day. */
  onSelectDay: (dateParam: string) => void;
}

/** Local-midnight cells for the six-week grid that fully contains `monthAnchor`'s month. */
function monthGrid(monthAnchor: Date): Date[] {
  const first = new Date(monthAnchor.getFullYear(), monthAnchor.getMonth(), 1);
  const gridStart = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
}

/**
 * Compact month picker for the left rail. The visible month tracks the selected week by default but
 * can be paged independently with the chevrons; clicking any day navigates the main grid to that
 * day's week. Today is marked with our primary token; days in the active week get a soft highlight.
 */
export function MiniMonth({ selectedWeekStart, today, onSelectDay }: MiniMonthProps) {
  const [monthAnchor, setMonthAnchor] = useState(
    () => new Date(selectedWeekStart.getFullYear(), selectedWeekStart.getMonth(), 1),
  );

  const cells = monthGrid(monthAnchor);
  const weekStart = startOfWeek(selectedWeekStart);
  const weekEnd = addDays(weekStart, 7);
  const monthLabel = monthAnchor.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  return (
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
          const inActiveWeek = day >= weekStart && day < weekEnd;
          return (
            <button
              key={toDateParam(day)}
              type="button"
              aria-label={day.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => onSelectDay(toDateParam(day))}
              className={cn(
                'mx-auto flex size-7 items-center justify-center rounded-full text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                !inMonth && 'text-muted-foreground/50',
                inMonth && !isToday && 'text-foreground',
                inActiveWeek && !isToday && 'bg-highlight/40',
                isToday && 'bg-primary font-semibold text-primary-foreground',
                !isToday && 'hover:bg-accent',
              )}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
