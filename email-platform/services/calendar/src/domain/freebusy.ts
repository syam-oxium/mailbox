/**
 * SYS-CAL-003 — Free/busy and scheduling assistant.
 */

export interface Interval {
  start: Date;
  end: Date;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

/** Merge overlapping/adjacent busy intervals into a normalized busy set. */
export function mergeBusy(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: Interval[] = [];
  for (const cur of sorted) {
    const last = merged[merged.length - 1];
    if (last && cur.start.getTime() <= last.end.getTime()) {
      if (cur.end.getTime() > last.end.getTime()) last.end = cur.end;
    } else {
      merged.push({ start: cur.start, end: cur.end });
    }
  }
  return merged;
}

/** Combine multiple attendees' busy sets into a single org-wide busy set. */
export function combineBusy(perAttendee: Interval[][]): Interval[] {
  return mergeBusy(perAttendee.flat());
}

/**
 * Find candidate meeting slots of `durationMs` within `[windowStart, windowEnd]`
 * that avoid all busy intervals. `stepMs` controls slot granularity.
 */
export function findFreeSlots(
  busy: Interval[],
  windowStart: Date,
  windowEnd: Date,
  durationMs: number,
  stepMs: number = 30 * 60 * 1000,
): Interval[] {
  const merged = mergeBusy(busy);
  const slots: Interval[] = [];
  for (let t = windowStart.getTime(); t + durationMs <= windowEnd.getTime(); t += stepMs) {
    const candidate: Interval = { start: new Date(t), end: new Date(t + durationMs) };
    if (!merged.some((b) => overlaps(candidate, b))) slots.push(candidate);
  }
  return slots;
}
