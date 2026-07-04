/**
 * Pure date helpers for the week calendar. Kept framework-free and side-effect-free so they are
 * trivially unit-testable and safe to import from both server and client modules.
 *
 * Weeks run Sunday → Saturday to match the Cron-style grid. All "week start" values are normalised to
 * local midnight of the Sunday so equality/keying is stable.
 */

export const HOURS_IN_DAY = 24;
export const DAYS_IN_WEEK = 7;
export const MINUTES_IN_DAY = HOURS_IN_DAY * 60;

/** Local midnight of the given date (mutation-free — always returns a fresh Date). */
export function startOfDay(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

/** The Sunday (local midnight) that opens the week containing `d`. */
export function startOfWeek(d: Date): Date {
  const out = startOfDay(d);
  out.setDate(out.getDate() - out.getDay());
  return out;
}

/** Add `days` calendar days, returning a new Date. */
export function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

/** Add `months` calendar months, returning a new Date (day-of-month clamps naturally via Date). */
export function addMonths(d: Date, months: number): Date {
  const out = new Date(d);
  out.setMonth(out.getMonth() + months);
  return out;
}

/** The seven day-midnights of the week that contains `d`, Sunday first. */
export function weekDays(d: Date): Date[] {
  const start = startOfWeek(d);
  return Array.from({ length: DAYS_IN_WEEK }, (_, i) => addDays(start, i));
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** `YYYY-MM-DD` in LOCAL time — the form used by the `?week=` search param and mini-month keys. */
export function toDateParam(d: Date): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parse a `YYYY-MM-DD` week param into a local-midnight Date; falls back to `now` when malformed. */
export function parseDateParam(value: string | undefined, now: Date): Date {
  if (!value) return startOfDay(now);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return startOfDay(now);
  const [, y, m, day] = match;
  const parsed = new Date(Number(y), Number(m) - 1, Number(day));
  return Number.isNaN(parsed.getTime()) ? startOfDay(now) : startOfDay(parsed);
}

/**
 * The clock hour (0–23) shown in a given IANA time zone for an absolute instant. Uses Intl so it is
 * DST- and offset-correct without pulling in a date library. Falls back to the local hour if the
 * zone is unknown to the runtime.
 */
export function hourInZone(instant: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hour12: false,
    }).formatToParts(instant);
    const hour = parts.find((p) => p.type === 'hour')?.value;
    const parsed = hour === undefined ? instant.getHours() : Number(hour);
    // Intl can emit "24" for midnight under hour12:false on some engines — normalise to 0.
    return parsed % HOURS_IN_DAY;
  } catch {
    return instant.getHours();
  }
}

/** Human hour label like "12 AM", "9 AM", "11 PM" for a 0–23 hour. */
export function formatHourLabel(hour: number): string {
  const normalized = ((hour % HOURS_IN_DAY) + HOURS_IN_DAY) % HOURS_IN_DAY;
  const period = normalized < 12 ? 'AM' : 'PM';
  const display = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${display} ${period}`;
}

/** Short GMT offset string (e.g. "GMT+05:30", "GMT-08:00") for a zone at the given instant. */
export function zoneOffsetLabel(timeZone: string, instant: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'longOffset',
    }).formatToParts(instant);
    const name = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (name) return name.replace('GMT', 'GMT').replace('UTC', 'GMT');
  } catch {
    /* fall through to the offset-free label */
  }
  return 'GMT';
}

/** The last segment of an IANA zone id as a friendly city label, e.g. "America/New_York" → "New York". */
export function zoneCityLabel(timeZone: string): string {
  const tail = timeZone.split('/').pop() ?? timeZone;
  return tail.replace(/_/g, ' ');
}

/** The browser's IANA zone, or "UTC" when it cannot be resolved (e.g. in a bare test runtime). */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Fractional-hour position (0–24) of an instant WITHIN its local day, for absolute grid placement.
 * 9:30 AM → 9.5. Clamped to [0, 24].
 */
export function dayFraction(instant: Date): number {
  const minutes = instant.getHours() * 60 + instant.getMinutes();
  return Math.max(0, Math.min(HOURS_IN_DAY, minutes / 60));
}

/** A curated set of common IANA zones offered by the timezone picker. */
export const COMMON_TIME_ZONES: string[] = [
  'Pacific/Honolulu',
  'America/Anchorage',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'America/Sao_Paulo',
  'Etc/UTC',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Athens',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
];
