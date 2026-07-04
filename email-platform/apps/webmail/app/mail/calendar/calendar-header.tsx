'use client';

import { Button } from '@email-platform/ui';
import { Popover, PopoverContent, PopoverTrigger } from '@email-platform/ui/popover';
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ViewMode } from './calendar-view';

const VIEW_LABELS: Record<ViewMode, string> = {
  day: 'Day',
  week: 'Week',
  month: 'Month',
};

const VIEW_ORDER: ViewMode[] = ['day', 'week', 'month'];

interface CalendarHeaderProps {
  /** The month/year spanning the visible week, e.g. "July 2026". */
  title: string;
  view: ViewMode;
  onViewChange: (view: ViewMode) => void;
  onToday: () => void;
  onPrev: () => void;
  onNext: () => void;
}

/**
 * The grid's top bar: a serif "Month YYYY" title in our beige look, a view dropdown (Day/Week/Month),
 * a Today button, and prev/next week chevrons. Navigation is delegated to the parent, which updates
 * the `?week=` param so the server re-windows.
 */
export function CalendarHeader({
  title,
  view,
  onViewChange,
  onToday,
  onPrev,
  onNext,
}: CalendarHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
      <div className="flex items-center gap-2">
        <h1 className="font-serif text-2xl font-normal leading-none tracking-tight">{title}</h1>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={onToday}>
          Today
        </Button>

        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" aria-label="Previous week" onClick={onPrev}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Next week" onClick={onNext}>
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              aria-label="Change calendar view"
            >
              {VIEW_LABELS[view]}
              <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-40 p-1">
            <ul role="menu" aria-label="Calendar view">
              {VIEW_ORDER.map((mode) => (
                <li key={mode}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={view === mode}
                    onClick={() => onViewChange(mode)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {VIEW_LABELS[mode]}
                    {view === mode && <Check className="size-4 text-primary" aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
