/**
 * Calendar event entity (SYS-CAL-001/007) plus resource booking (SYS-CAL-005).
 */
import type { PartStat } from './icalendar';

export interface EventAttendee {
  email: string;
  partstat: PartStat;
}

export interface CalendarEvent {
  id: string;
  uid: string;
  calendarId: string;
  organizer: string;
  summary: string;
  location?: string;
  description?: string;
  /** Whole-day event (no meaningful time-of-day). */
  allDay?: boolean;
  /** Video/conferencing join link or dial-in details. */
  conferencing?: string;
  start: Date;
  end: Date;
  /** RFC 5545 RRULE line (without leading RRULE: also accepted). */
  rrule?: string;
  exDates: Date[];
  attendees: EventAttendee[];
  resourceId?: string;
  /** Reminder lead times in minutes before start. */
  reminderMinutes: number[];
  sequence: number;
}

export interface Resource {
  id: string;
  name: string;
  capacity: number;
}

export interface ResourceBooking {
  resourceId: string;
  eventId: string;
  start: Date;
  end: Date;
}

export interface Reminder {
  eventId: string;
  fireAt: Date;
  fired: boolean;
}
