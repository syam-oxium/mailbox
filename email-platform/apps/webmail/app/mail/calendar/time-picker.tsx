'use client';

import { useEffect, useRef, useState, type JSX } from 'react';
import { cn, Input } from '@email-platform/ui';
import { Popover, PopoverContent, PopoverTrigger } from '@email-platform/ui/popover';
import { Check, Clock } from 'lucide-react';
import { formatTime12h, parseTimeInput, quarterHourOptions } from './time-format';

/**
 * Flat/modern time picker for the event editor, replacing the native `<input type="time">`.
 * Controlled: the trigger shows the 12-hour label for `value` (an `HH:MM` 24-hour string, matching
 * `toTimeInput`), and the popover offers a scrollable list of 15-minute increments plus a free-text
 * input that tolerantly parses "7:30 pm" / "19:30" into `HH:MM`. Selecting or committing a valid
 * time emits it via `onChange` and closes the popover; the list auto-scrolls to the current value on
 * open.
 */

const OPTIONS = quarterHourOptions();

export interface TimePickerProps {
  /** The selected time as `HH:MM` 24-hour, matching `toTimeInput`'s output. */
  value: string;
  onChange: (next: string) => void;
  ariaLabel?: string;
}

export function TimePicker({ value, onChange, ariaLabel }: TimePickerProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);

  // Scroll the highlighted option into view whenever the popover opens.
  useEffect(() => {
    if (open) selectedRef.current?.scrollIntoView({ block: 'center' });
  }, [open]);

  const select = (next: string) => {
    onChange(next);
    setDraft('');
    setOpen(false);
  };

  const commitDraft = () => {
    const parsed = parseTimeInput(draft);
    if (parsed) select(parsed);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) setDraft('');
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel ?? 'Pick time'}
          className="inline-flex items-center gap-2 rounded-lg border border-input bg-card px-3 py-1.5 text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Clock className="size-4 text-muted-foreground" aria-hidden="true" />
          {formatTime12h(value)}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-40 p-1">
        <Input
          aria-label={`${ariaLabel ?? 'Time'} entry`}
          placeholder="e.g. 7:30 pm"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
            }
          }}
          onBlur={commitDraft}
          className="mb-1 h-8"
        />
        <ul
          ref={listRef}
          aria-label={ariaLabel ?? 'Times'}
          className="max-h-60 overflow-auto scrollbar-soft"
        >
          {OPTIONS.map((option) => {
            const isSelected = option === value;
            return (
              <li key={option}>
                <button
                  ref={isSelected ? selectedRef : undefined}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => select(option)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected && 'bg-accent font-medium',
                  )}
                >
                  <Check
                    className={cn('size-3.5 text-primary', !isSelected && 'invisible')}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{formatTime12h(option)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
