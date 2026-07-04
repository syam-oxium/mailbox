'use client';

import { useMemo, useState } from 'react';
import { Button, Input, Label } from '@email-platform/ui';
import { NativeSelect } from '@email-platform/ui/native-select';

/**
 * Repeat editor (Cron-style "Repeat" popover), rebuilt in our design system. Owns the recurrence
 * form and emits an RFC 5545 RRULE string via `onChange` — or `null` when the event "Does not
 * repeat". The pure builder/describer below are DOM-free so they can be unit-tested and reused by
 * the event editor's human summary.
 */

export type RepeatFreq = 'DAILY' | 'WEEKLY' | 'MONTHLY';

/** Two-letter iCal weekday codes, ordered Sunday-first to match the toggle row. */
export const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
export type WeekdayCode = (typeof WEEKDAYS)[number];

const WEEKDAY_LABEL: Record<WeekdayCode, string> = {
  SU: 'Sunday',
  MO: 'Monday',
  TU: 'Tuesday',
  WE: 'Wednesday',
  TH: 'Thursday',
  FR: 'Friday',
  SA: 'Saturday',
};

/** Short label used for the single-letter toggle chips (Su..Sa). */
const WEEKDAY_SHORT: Record<WeekdayCode, string> = {
  SU: 'Su',
  MO: 'Mo',
  TU: 'Tu',
  WE: 'We',
  TH: 'Th',
  FR: 'Fr',
  SA: 'Sa',
};

export type RepeatEnds =
  | { kind: 'never' }
  | { kind: 'on'; date: string } // ISO calendar date, `YYYY-MM-DD`
  | { kind: 'after'; count: number };

export interface RepeatParts {
  freq: RepeatFreq;
  interval: number;
  byDay: WeekdayCode[];
  ends: RepeatEnds;
}

const FREQ_NOUN: Record<RepeatFreq, string> = {
  DAILY: 'day',
  WEEKLY: 'week',
  MONTHLY: 'month',
};

/** Format a `YYYY-MM-DD` calendar date as the iCal `UNTIL` value (`YYYYMMDD`). */
function toICalDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

/** Parse an iCal `UNTIL` value (`YYYYMMDD` or `YYYYMMDDT…Z`) back to `YYYY-MM-DD`. */
function fromICalDate(value: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(value.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

/**
 * Build an RFC 5545 RRULE string from editor parts. Pure and DOM-free. Weekly rules emit a
 * `BYDAY` list only when at least one day is selected; `INTERVAL` is omitted when it is 1 (the
 * spec default). Returns the property value without the leading `RRULE:` prefix, matching the form
 * the calendar service stores.
 */
export function buildRRule(parts: RepeatParts): string {
  const segments = [`FREQ=${parts.freq}`];
  const interval = Math.max(1, Math.floor(parts.interval || 1));
  if (interval > 1) segments.push(`INTERVAL=${interval}`);
  if (parts.freq === 'WEEKLY' && parts.byDay.length > 0) {
    const ordered = WEEKDAYS.filter((d) => parts.byDay.includes(d));
    segments.push(`BYDAY=${ordered.join(',')}`);
  }
  if (parts.ends.kind === 'after') {
    segments.push(`COUNT=${Math.max(1, Math.floor(parts.ends.count || 1))}`);
  } else if (parts.ends.kind === 'on' && parts.ends.date) {
    segments.push(`UNTIL=${toICalDate(parts.ends.date)}`);
  }
  return segments.join(';');
}

/** Parse a stored RRULE value back into editor parts so an existing rule can be edited. */
export function parseRepeatParts(rrule: string): RepeatParts {
  const body = rrule.replace(/^RRULE:/i, '');
  const map = new Map<string, string>();
  for (const kv of body.split(';')) {
    const [k, v] = kv.split('=');
    if (k && v) map.set(k.toUpperCase(), v);
  }
  const rawFreq = (map.get('FREQ') ?? 'WEEKLY').toUpperCase();
  const freq: RepeatFreq =
    rawFreq === 'DAILY' || rawFreq === 'MONTHLY' ? (rawFreq as RepeatFreq) : 'WEEKLY';
  const byDay = (map.get('BYDAY') ?? '')
    .split(',')
    .map((d) => d.toUpperCase())
    .filter((d): d is WeekdayCode => (WEEKDAYS as readonly string[]).includes(d));
  let ends: RepeatEnds = { kind: 'never' };
  if (map.has('COUNT')) ends = { kind: 'after', count: Math.max(1, Number(map.get('COUNT'))) };
  else if (map.has('UNTIL')) ends = { kind: 'on', date: fromICalDate(map.get('UNTIL')!) };
  return {
    freq,
    interval: map.has('INTERVAL') ? Math.max(1, Number(map.get('INTERVAL'))) : 1,
    byDay,
    ends,
  };
}

/**
 * Render a stored RRULE as a short human summary for the Repeat chip ("Weekly on Mon, Wed",
 * "Every 2 weeks"). Pure and DOM-free. Returns an empty string for a null/blank rule.
 */
export function describeRRule(rrule: string | null | undefined): string {
  if (!rrule) return '';
  const parts = parseRepeatParts(rrule);
  const noun = FREQ_NOUN[parts.freq];
  const cadence =
    parts.interval > 1
      ? `Every ${parts.interval} ${noun}s`
      : { DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly' }[parts.freq];

  let summary = cadence;
  if (parts.freq === 'WEEKLY' && parts.byDay.length > 0) {
    const days = WEEKDAYS.filter((d) => parts.byDay.includes(d)).map((d) =>
      WEEKDAY_LABEL[d].slice(0, 3),
    );
    summary += ` on ${days.join(', ')}`;
  }
  if (parts.ends.kind === 'after') {
    summary += `, ${parts.ends.count} times`;
  } else if (parts.ends.kind === 'on' && parts.ends.date) {
    summary += `, until ${parts.ends.date}`;
  }
  return summary;
}

const DEFAULT_PARTS: RepeatParts = {
  freq: 'WEEKLY',
  interval: 1,
  byDay: [],
  ends: { kind: 'never' },
};

export interface RepeatEditorProps {
  /** The event's current RRULE (without prefix), or null when it does not repeat. */
  rrule: string | null | undefined;
  /** Emit a new RRULE, or null to clear recurrence. */
  onChange: (rrule: string | null) => void;
}

/**
 * The Repeat form body. Rendered inside a Popover by the event editor; kept free of the popover
 * shell so it can be dropped in wherever the recurrence form is needed. Local state is seeded from
 * the incoming rule and pushed up on "Done"; "Does not repeat" clears it immediately.
 */
export function RepeatEditor({ rrule, onChange }: RepeatEditorProps) {
  const initial = useMemo(() => (rrule ? parseRepeatParts(rrule) : DEFAULT_PARTS), [rrule]);
  const [parts, setParts] = useState<RepeatParts>(initial);

  const toggleDay = (day: WeekdayCode) =>
    setParts((prev) => ({
      ...prev,
      byDay: prev.byDay.includes(day) ? prev.byDay.filter((d) => d !== day) : [...prev.byDay, day],
    }));

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="repeat-interval" className="text-xs text-muted-foreground">
          Every
        </Label>
        <div className="flex items-center gap-2">
          <Input
            id="repeat-interval"
            type="number"
            min={1}
            aria-label="Repeat interval"
            value={parts.interval}
            onChange={(e) =>
              setParts((prev) => ({ ...prev, interval: Math.max(1, Number(e.target.value) || 1) }))
            }
            className="w-16"
          />
          <NativeSelect
            aria-label="Repeat frequency"
            value={parts.freq}
            onChange={(e) => setParts((prev) => ({ ...prev, freq: e.target.value as RepeatFreq }))}
          >
            <option value="DAILY">{parts.interval > 1 ? 'days' : 'day'}</option>
            <option value="WEEKLY">{parts.interval > 1 ? 'weeks' : 'week'}</option>
            <option value="MONTHLY">{parts.interval > 1 ? 'months' : 'month'}</option>
          </NativeSelect>
        </div>
      </div>

      {parts.freq === 'WEEKLY' && (
        <div className="grid gap-1.5">
          <span className="text-xs text-muted-foreground">On</span>
          <div className="flex flex-wrap gap-1">
            {WEEKDAYS.map((day) => {
              const active = parts.byDay.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  role="checkbox"
                  aria-checked={active}
                  aria-label={WEEKDAY_LABEL[day]}
                  onClick={() => toggleDay(day)}
                  className={
                    active
                      ? 'flex size-8 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground'
                      : 'flex size-8 items-center justify-center rounded-full border border-border text-xs text-muted-foreground transition-colors hover:bg-accent'
                  }
                >
                  {WEEKDAY_SHORT[day]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="repeat-ends" className="text-xs text-muted-foreground">
          Ends
        </Label>
        <NativeSelect
          id="repeat-ends"
          aria-label="Ends"
          value={parts.ends.kind}
          onChange={(e) => {
            const kind = e.target.value as RepeatEnds['kind'];
            setParts((prev) => ({
              ...prev,
              ends:
                kind === 'never'
                  ? { kind: 'never' }
                  : kind === 'after'
                    ? { kind: 'after', count: 10 }
                    : { kind: 'on', date: '' },
            }));
          }}
        >
          <option value="never">Never</option>
          <option value="on">On date</option>
          <option value="after">After</option>
        </NativeSelect>

        {parts.ends.kind === 'on' && (
          <Input
            type="date"
            aria-label="Ends on"
            value={parts.ends.date}
            onChange={(e) =>
              setParts((prev) => ({ ...prev, ends: { kind: 'on', date: e.target.value } }))
            }
          />
        )}
        {parts.ends.kind === 'after' && (
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={1}
              aria-label="Occurrence count"
              value={parts.ends.count}
              onChange={(e) =>
                setParts((prev) => ({
                  ...prev,
                  ends: { kind: 'after', count: Math.max(1, Number(e.target.value) || 1) },
                }))
              }
              className="w-16"
            />
            <span className="text-sm text-muted-foreground">times</span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setParts(DEFAULT_PARTS);
            onChange(null);
          }}
        >
          Does not repeat
        </Button>
        <Button type="button" size="sm" onClick={() => onChange(buildRRule(parts))}>
          Done
        </Button>
      </div>
    </div>
  );
}
