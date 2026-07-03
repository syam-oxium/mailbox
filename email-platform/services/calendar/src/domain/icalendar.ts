/**
 * SYS-CAL-002 / SYS-CAL-008 — iCalendar (RFC 5545) VEVENT serialization and
 * iTIP (RFC 5546) method handling for invitations.
 */
import { ValidationError } from '@email-platform/domain-core';
import { formatICalDate, parseICalDate } from './recurrence';

export type ITipMethod = 'PUBLISH' | 'REQUEST' | 'REPLY' | 'CANCEL';

export type PartStat = 'NEEDS-ACTION' | 'ACCEPTED' | 'DECLINED' | 'TENTATIVE';

export interface VEvent {
  uid: string;
  summary: string;
  start: Date;
  end: Date;
  organizer?: string;
  attendees?: { email: string; partstat?: PartStat }[];
  rrule?: string;
  location?: string;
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
  if (event.organizer) lines.push(`ORGANIZER:mailto:${event.organizer}`);
  for (const a of event.attendees ?? []) {
    lines.push(`ATTENDEE;PARTSTAT=${a.partstat ?? 'NEEDS-ACTION'}:mailto:${a.email}`);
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
      const [k, v] = p.split('=');
      if (k && v) params.set(k.toUpperCase(), v);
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
      case 'DTSTART':
        if (inEvent) event.start = parseICalDate(value);
        break;
      case 'DTEND':
        if (inEvent) event.end = parseICalDate(value);
        break;
      case 'ORGANIZER':
        if (inEvent) event.organizer = value.replace(/^mailto:/i, '');
        break;
      case 'ATTENDEE':
        if (inEvent) {
          event.attendees!.push({
            email: value.replace(/^mailto:/i, ''),
            partstat: (params.get('PARTSTAT') as PartStat) ?? 'NEEDS-ACTION',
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
