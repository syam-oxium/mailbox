/**
 * Pure date/time helpers for the event editor's time-and-date row. The editor works in local time
 * for display (native `<input type="time|date">` are local) but stores ISO strings, so these
 * bridge the two. DOM-free and unit-testable.
 */

/** Two-digit zero-padded string for a small non-negative integer. */
function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Extract the local `HH:MM` time from an ISO instant. */
export function toTimeInput(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Extract the local `YYYY-MM-DD` calendar date from an ISO instant. */
export function toDateInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Combine a `YYYY-MM-DD` date and `HH:MM` time (local) back into an ISO instant. */
export function fromDateAndTime(dateInput: string, timeInput: string): string {
  const [y, mo, d] = dateInput.split('-').map(Number);
  const [hh, mm] = timeInput.split(':').map(Number);
  return new Date(y, (mo ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0, 0).toISOString();
}

/** Human-friendly duration between two ISO instants ("30 mins", "1 h", "1 h 30 m"). */
export function durationHint(startIso: string, endIso: string): string {
  const minutes = Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000);
  if (minutes <= 0) return '0 mins';
  if (minutes < 60) return `${minutes} mins`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} m`;
}
