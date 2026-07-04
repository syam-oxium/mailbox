/**
 * Pure time/date formatting helpers for the custom date/time pickers. DOM-free and unit-testable.
 *
 * Times are the same `HH:MM` 24-hour strings that `toTimeInput` emits, so the pickers are drop-in
 * replacements for the old native `<input type="time">`. Dates are plain `YYYY-MM-DD` calendar
 * strings (no timezone) matching `toDateInput`.
 */

/** Two-digit zero-padded string for a small non-negative integer. */
function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Format an `HH:MM` 24-hour time as a 12-hour label, e.g. "07:30" → "7:30 AM", "19:30" → "7:30 PM". */
export function formatTime12h(value: string): string {
  const [h, m] = value.split(':').map(Number);
  const hh = Number.isFinite(h) ? h : 0;
  const mm = Number.isFinite(m) ? m : 0;
  const period = hh < 12 ? 'AM' : 'PM';
  const display = hh % 12 === 0 ? 12 : hh % 12;
  return `${display}:${pad(mm)} ${period}`;
}

/**
 * Tolerantly parse free text into an `HH:MM` 24-hour string. Accepts "7:30 pm", "19:30", "7pm",
 * "7 am", "0730". Returns `null` when nothing sensible can be extracted so callers can ignore it.
 */
export function parseTimeInput(raw: string): string | null {
  const text = raw.trim().toLowerCase();
  if (text === '') return null;

  const meridiem = /\b(a\.?m\.?|p\.?m\.?)\b|(am|pm)$/.exec(text);
  const isPm = /p/.test(meridiem?.[0] ?? '');
  const isAm = /a/.test(meridiem?.[0] ?? '');

  // Grab the first "H", "H:MM", or bare "HHMM" run of digits.
  const match = /(\d{1,2})(?::?(\d{2}))?/.exec(text);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = match[2] !== undefined ? Number(match[2]) : 0;
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours > 23 || minutes > 59) return null;

  if (isPm && hours < 12) hours += 12;
  if (isAm && hours === 12) hours = 0;

  return `${pad(hours)}:${pad(minutes)}`;
}

/** The `HH:MM` times at 15-minute increments across a full day: "00:00", "00:15", … "23:45". */
export function quarterHourOptions(): string[] {
  const out: string[] = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += 15) {
    out.push(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`);
  }
  return out;
}

/** Parse a `YYYY-MM-DD` string into its numeric parts (no Date, no timezone). */
export function parseDateInput(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/** `YYYY-MM-DD` for a plain calendar date's parts (month is 1–12). */
export function toDateInputParts(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Human-friendly label for a `YYYY-MM-DD` date, e.g. "Mon, 29 Jun 2026". Day-before-month order is
 * built explicitly so it is stable across runtime locales. Falls back to the raw string when it
 * cannot be parsed so the trigger never renders blank.
 */
export function formatDateLabel(value: string): string {
  const parts = parseDateInput(value);
  if (!parts) return value;
  const d = new Date(parts.year, parts.month - 1, parts.day);
  return `${WEEKDAY_SHORT[d.getDay()]}, ${parts.day} ${MONTH_SHORT[parts.month - 1]} ${parts.year}`;
}
