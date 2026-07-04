/**
 * SYS-CAL-002 / SYS-CAL-008 — iCalendar (RFC 5545) VEVENT serialization and
 * iTIP (RFC 5546) method handling for invitations.
 */
import { ValidationError } from '@email-platform/domain-core';
import { formatICalDate, parseICalDate } from './recurrence';

export type ITipMethod = 'PUBLISH' | 'REQUEST' | 'REPLY' | 'CANCEL';

export type PartStat = 'NEEDS-ACTION' | 'ACCEPTED' | 'DECLINED' | 'TENTATIVE';

export interface VEventAttendee {
  email: string;
  partstat?: PartStat;
  /** Display name from the ATTENDEE `CN=` parameter, when present. */
  cn?: string;
}

export interface VEvent {
  uid: string;
  summary: string;
  start: Date;
  end: Date;
  /** True when DTSTART carries `VALUE=DATE` (a date-only, all-day event). */
  allDay?: boolean;
  organizer?: string;
  /** Display name from the ORGANIZER `CN=` parameter, when present. */
  organizerName?: string;
  attendees?: VEventAttendee[];
  rrule?: string;
  location?: string;
  description?: string;
  sequence?: number;
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function unescapeText(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

/** Quote a parameter value (per RFC 5545 §3.2) when it contains a space or a delimiter. */
function quoteParam(value: string): string {
  return /[";:,]|\s/.test(value) ? `"${value.replace(/"/g, '')}"` : value;
}

/**
 * Convert a wall-clock time expressed in an IANA time zone to an absolute instant, without a date
 * library. Uses the single-offset-correction trick: guess the instant as if the wall time were UTC,
 * see what wall time that guess actually shows in the zone, and subtract the difference. Correct
 * except for the rare wall times that fall inside a DST transition gap. `month` is 0-based.
 */
function zonedWallTimeToInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(year, month, day, hour, minute, second);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(guess));
    const part = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
    const shown = Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
      part('second'),
    );
    return new Date(guess - (shown - guess));
  } catch {
    return new Date(guess);
  }
}

/**
 * Parse a DTSTART/DTEND value with its parameters into an absolute instant. Handles `VALUE=DATE`
 * (all-day), UTC (`…Z`), zoned (`TZID=…`), and floating local times.
 */
function parseDateTimeValue(
  value: string,
  params: Map<string, string>,
): { date: Date; allDay: boolean } {
  const v = value.trim();
  const dateMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (dateMatch && (params.get('VALUE') === 'DATE' || !v.includes('T'))) {
    const [, y, mo, d] = dateMatch;
    return { date: new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d))), allDay: true };
  }
  const dtMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(v);
  if (!dtMatch) return { date: parseICalDate(v), allDay: false };
  const [, y, mo, d, hh, mm, ss, z] = dtMatch;
  const nums = [Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss)] as const;
  const tzid = params.get('TZID');
  if (z === 'Z') {
    return {
      date: new Date(Date.UTC(nums[0], nums[1], nums[2], nums[3], nums[4], nums[5])),
      allDay: false,
    };
  }
  if (tzid) {
    return {
      date: zonedWallTimeToInstant(nums[0], nums[1], nums[2], nums[3], nums[4], nums[5], tzid),
      allDay: false,
    };
  }
  // Floating local time — interpret in the host's local zone.
  return { date: new Date(nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]), allDay: false };
}

/** Serialize a VEVENT (optionally wrapped in a VCALENDAR with an iTIP METHOD). */
export function serializeICalendar(event: VEvent, method?: ITipMethod): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Email Platform//Calendar//EN',
  ];
  if (method) lines.push(`METHOD:${method}`);
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:${event.uid}`);
  lines.push(`SUMMARY:${escapeText(event.summary)}`);
  lines.push(`DTSTART:${formatICalDate(event.start)}`);
  lines.push(`DTEND:${formatICalDate(event.end)}`);
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  if (event.organizer) {
    const cn = event.organizerName ? `;CN=${quoteParam(event.organizerName)}` : '';
    lines.push(`ORGANIZER${cn}:mailto:${event.organizer}`);
  }
  for (const a of event.attendees ?? []) {
    const cn = a.cn ? `;CN=${quoteParam(a.cn)}` : '';
    lines.push(`ATTENDEE${cn};PARTSTAT=${a.partstat ?? 'NEEDS-ACTION'}:mailto:${a.email}`);
  }
  if (event.rrule)
    lines.push(event.rrule.startsWith('RRULE:') ? event.rrule : `RRULE:${event.rrule}`);
  lines.push(`SEQUENCE:${event.sequence ?? 0}`);
  lines.push('END:VEVENT');
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/** Parse a VCALENDAR/VEVENT string back into a {@link VEvent} (single event). */
export function parseICalendar(text: string): { event: VEvent; method?: ITipMethod } {
  const unfolded = text.replace(/\r\n[ \t]/g, '').split(/\r?\n/);
  const event: Partial<VEvent> = { attendees: [] };
  let method: ITipMethod | undefined;
  let inEvent = false;

  for (const raw of unfolded) {
    const idx = raw.indexOf(':');
    if (idx === -1) continue;
    const left = raw.slice(0, idx);
    const value = raw.slice(idx + 1);
    const [name = '', ...paramParts] = left.split(';');
    const params = new Map<string, string>();
    for (const p of paramParts) {
      const eq = p.indexOf('=');
      if (eq === -1) continue;
      const k = p.slice(0, eq);
      let v = p.slice(eq + 1);
      if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
      if (k) params.set(k.toUpperCase(), v);
    }

    switch (name.toUpperCase()) {
      case 'METHOD':
        method = value as ITipMethod;
        break;
      case 'BEGIN':
        if (value === 'VEVENT') inEvent = true;
        break;
      case 'END':
        if (value === 'VEVENT') inEvent = false;
        break;
      case 'UID':
        if (inEvent) event.uid = value;
        break;
      case 'SUMMARY':
        if (inEvent) event.summary = unescapeText(value);
        break;
      case 'LOCATION':
        if (inEvent) event.location = unescapeText(value);
        break;
      case 'DESCRIPTION':
        if (inEvent) event.description = unescapeText(value);
        break;
      case 'DTSTART':
        if (inEvent) {
          const parsed = parseDateTimeValue(value, params);
          event.start = parsed.date;
          if (parsed.allDay) event.allDay = true;
        }
        break;
      case 'DTEND':
        if (inEvent) event.end = parseDateTimeValue(value, params).date;
        break;
      case 'ORGANIZER':
        if (inEvent) {
          event.organizer = value.replace(/^mailto:/i, '');
          const cn = params.get('CN');
          if (cn) event.organizerName = cn;
        }
        break;
      case 'ATTENDEE':
        if (inEvent) {
          const cn = params.get('CN');
          event.attendees!.push({
            email: value.replace(/^mailto:/i, ''),
            partstat: (params.get('PARTSTAT') as PartStat) ?? 'NEEDS-ACTION',
            ...(cn ? { cn } : {}),
          });
        }
        break;
      case 'RRULE':
        if (inEvent) event.rrule = `RRULE:${value}`;
        break;
      case 'SEQUENCE':
        if (inEvent) event.sequence = Number(value);
        break;
      default:
        break;
    }
  }

  if (!event.uid || !event.start || !event.end || event.summary === undefined) {
    throw new ValidationError('VEVENT missing required UID/DTSTART/DTEND/SUMMARY');
  }
  return { event: event as VEvent, method };
}
