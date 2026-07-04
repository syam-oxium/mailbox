'use client';

import { Popover, PopoverContent, PopoverTrigger } from '@email-platform/ui/popover';
import { Plus } from 'lucide-react';
import { COMMON_TIME_ZONES, zoneCityLabel, zoneOffsetLabel } from './date-utils';

interface TimeZonePickerProps {
  /** Zones already shown; excluded from the offer list so you can't add a duplicate. */
  activeZones: string[];
  onAdd: (zone: string) => void;
}

/**
 * The small "+" control at the top of the time-label gutter. Opens a popover of common IANA zones,
 * each labelled with its GMT offset and city (e.g. "GMT+00:00 London"), and appends the chosen zone
 * as an extra hour-label column in the grid. Zones already present are filtered out.
 */
export function TimeZonePicker({ activeZones, onAdd }: TimeZonePickerProps) {
  const now = new Date();
  const options = COMMON_TIME_ZONES.filter((z) => !activeZones.includes(z));

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Add time zone"
          title="Add time zone"
          className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Add time zone</p>
        <ul aria-label="Time zones" className="max-h-72 overflow-auto scrollbar-soft">
          {options.map((zone) => (
            <li key={zone}>
              <button
                type="button"
                onClick={() => onAdd(zone)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="w-24 shrink-0 tabular-nums text-muted-foreground">
                  {zoneOffsetLabel(zone, now)}
                </span>
                <span className="min-w-0 flex-1 truncate">{zoneCityLabel(zone)}</span>
              </button>
            </li>
          ))}
          {options.length === 0 && (
            <li className="px-2 py-1.5 text-[13px] text-muted-foreground">All zones added.</li>
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
