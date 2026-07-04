/**
 * SYS-CAL-001 — Recurring events with exceptions.
 *
 * A pragmatic RFC 5545 RRULE subset: FREQ (DAILY/WEEKLY/MONTHLY/YEARLY),
 * INTERVAL, COUNT, UNTIL, and BYDAY (for WEEKLY). EXDATE removes specific
 * occurrences; RDATE adds extra ones. Expansion is deterministic.
 */
import { ValidationError } from '@email-platform/domain-core';

export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export type Weekday = 'SU' | 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA';

const WEEKDAY_INDEX: Record<Weekday, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

export interface RecurrenceRule {
  freq: Frequency;
  interval: number;
  count?: number;
  until?: Date;
  byDay?: Weekday[];
}

export interface RecurrenceSpec {
  start: Date;
  rule: RecurrenceRule;
  /** Occurrences to remove (matched by exact start instant). */
  exDates?: Date[];
  /** Extra occurrences to add. */
  rDates?: Date[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Parse an RFC 5545 `RRULE:` line into a {@link RecurrenceRule}. */
export function parseRRule(line: string): RecurrenceRule {
  const body = line.replace(/^RRULE:/i, '');
  const parts = new Map<string, string>();
  for (const kv of body.split(';')) {
    const [k, v] = kv.split('=');
    if (k && v) parts.set(k.toUpperCase(), v);
  }
  const freq = parts.get('FREQ') as Frequency | undefined;
  if (!freq || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) {
    throw new ValidationError(`unsupported FREQ: ${freq ?? '(none)'}`);
  }
  const rule: RecurrenceRule = {
    freq,
    interval: parts.has('INTERVAL') ? Math.max(1, Number(parts.get('INTERVAL'))) : 1,
  };
  if (parts.has('COUNT')) rule.count = Number(parts.get('COUNT'));
  if (parts.has('UNTIL')) {
    const raw = parts.get('UNTIL')!;
    const at = parseICalDate(raw);
    // A date-only UNTIL (YYYYMMDD, no time) is inclusive of the whole day per RFC 5545 — extend it to
    // end-of-day so the final day's occurrences are retained (a bare date would otherwise cut at 00:00Z).
    rule.until = raw.includes('T') ? at : new Date(at.getTime() + 86_400_000 - 1_000);
  }
  if (parts.has('BYDAY')) {
    rule.byDay = parts
      .get('BYDAY')!
      .split(',')
      .map((d) => d.toUpperCase() as Weekday);
  }
  return rule;
}

/** Parse `YYYYMMDD` or `YYYYMMDDTHHMMSSZ` iCal date forms into a Date (UTC). */
export function parseICalDate(value: string): Date {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(value.trim());
  if (!m) throw new ValidationError(`invalid iCal date: ${value}`);
  const [, y, mo, d, hh, mm, ss] = m;
  return new Date(
    Date.UTC(
      Number(y),
      Number(mo) - 1,
      Number(d),
      Number(hh ?? '0'),
      Number(mm ?? '0'),
      Number(ss ?? '0'),
    ),
  );
}

export function formatICalDate(date: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return (
    `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}` +
    `T${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`
  );
}

function addInterval(base: Date, freq: Frequency, n: number): Date {
  const d = new Date(base);
  switch (freq) {
    case 'DAILY':
      d.setUTCDate(d.getUTCDate() + n);
      break;
    case 'WEEKLY':
      d.setUTCDate(d.getUTCDate() + n * 7);
      break;
    case 'MONTHLY':
      d.setUTCMonth(d.getUTCMonth() + n);
      break;
    case 'YEARLY':
      d.setUTCFullYear(d.getUTCFullYear() + n);
      break;
  }
  return d;
}

const sameInstant = (a: Date, b: Date) => a.getTime() === b.getTime();

/**
 * Expand a recurrence into concrete start instants within `[rangeStart, rangeEnd]`.
 * A safety cap bounds runaway rules that lack COUNT/UNTIL.
 */
export function expandOccurrences(
  spec: RecurrenceSpec,
  rangeStart: Date,
  rangeEnd: Date,
  hardCap = 1000,
): Date[] {
  const { start, rule } = spec;
  const exSet = new Set((spec.exDates ?? []).map((d) => d.getTime()));
  const results: Date[] = [];

  const within = (d: Date) =>
    d.getTime() >= rangeStart.getTime() && d.getTime() <= rangeEnd.getTime();
  const pastUntil = (d: Date) => rule.until !== undefined && d.getTime() > rule.until.getTime();

  let emitted = 0;
  let guard = 0;

  if (rule.freq === 'WEEKLY' && rule.byDay && rule.byDay.length > 0) {
    const targetDays = new Set(rule.byDay.map((d) => WEEKDAY_INDEX[d]));
    // Walk week-by-week from the week containing `start`.
    let weekStart = new Date(start);
    weekStart.setUTCHours(start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds(), 0);
    weekStart = new Date(weekStart.getTime() - WEEKDAY_INDEX[dayCode(start)] * DAY_MS);

    while (guard < hardCap) {
      guard += 1;
      for (let i = 0; i < 7; i += 1) {
        const candidate = new Date(weekStart.getTime() + i * DAY_MS);
        if (candidate.getTime() < start.getTime()) continue;
        if (!targetDays.has(candidate.getUTCDay())) continue;
        if (pastUntil(candidate)) return finalize(results, spec, rangeStart, rangeEnd);
        if (rule.count !== undefined && emitted >= rule.count)
          return finalize(results, spec, rangeStart, rangeEnd);
        emitted += 1;
        if (!exSet.has(candidate.getTime()) && within(candidate)) results.push(candidate);
      }
      weekStart = new Date(weekStart.getTime() + rule.interval * 7 * DAY_MS);
      if (weekStart.getTime() > rangeEnd.getTime() && rule.count === undefined) break;
    }
    return finalize(results, spec, rangeStart, rangeEnd);
  }

  let occurrence = new Date(start);
  let step = 0;
  while (guard < hardCap) {
    guard += 1;
    occurrence = addInterval(start, rule.freq, step * rule.interval);
    step += 1;
    if (pastUntil(occurrence)) break;
    if (rule.count !== undefined && emitted >= rule.count) break;
    emitted += 1;
    if (!exSet.has(occurrence.getTime()) && within(occurrence)) results.push(occurrence);
    if (occurrence.getTime() > rangeEnd.getTime() && rule.count === undefined && !rule.until) break;
  }
  return finalize(results, spec, rangeStart, rangeEnd);
}

function dayCode(d: Date): Weekday {
  return (['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as Weekday[])[d.getUTCDay()]!;
}

function finalize(results: Date[], spec: RecurrenceSpec, rangeStart: Date, rangeEnd: Date): Date[] {
  const exSet = new Set((spec.exDates ?? []).map((d) => d.getTime()));
  for (const r of spec.rDates ?? []) {
    if (exSet.has(r.getTime())) continue;
    if (r.getTime() < rangeStart.getTime() || r.getTime() > rangeEnd.getTime()) continue;
    if (!results.some((x) => sameInstant(x, r))) results.push(r);
  }
  return results.sort((a, b) => a.getTime() - b.getTime());
}
