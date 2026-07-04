'use client';

import { Checkbox } from '@email-platform/ui';
import type { CalendarVM } from './calendar-types';

/** Maps a calendar's colour token to a background class for its dot. Extend as calendars grow. */
const COLOR_DOT: Record<string, string> = {
  primary: 'bg-primary',
  highlight: 'bg-highlight',
  success: 'bg-success',
  destructive: 'bg-destructive',
};

interface CalendarListProps {
  calendars: CalendarVM[];
  /** Ids currently visible in the grid. */
  visibleIds: string[];
  onToggle: (id: string) => void;
}

/**
 * The left-rail list of the user's calendars. Each row is a colour dot + name + a visibility
 * checkbox; toggling is a purely local view concern (the grid filters on `visibleIds`), so no server
 * round-trip is involved. For now the only calendar is the user's primary `cal:<owner>`.
 */
export function CalendarList({ calendars, visibleIds, onToggle }: CalendarListProps) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Calendars
      </p>
      <ul className="space-y-1">
        {calendars.map((cal) => {
          const checked = visibleIds.includes(cal.id);
          return (
            <li key={cal.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-accent">
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => onToggle(cal.id)}
                  aria-label={`Toggle ${cal.name} calendar`}
                />
                <span
                  className={`size-2.5 shrink-0 rounded-full ${COLOR_DOT[cal.color] ?? 'bg-primary'}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-sm">{cal.name}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
