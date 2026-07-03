import type { CalendarEvent, Resource, ResourceBooking, Reminder } from '../../domain/event';
import type { CalendarGrant } from '../../domain/access';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export interface CalendarRepo {
  putEvent(event: CalendarEvent): Promise<void>;
  getEvent(id: string): Promise<CalendarEvent | null>;
  removeEvent(id: string): Promise<void>;
  eventsByCalendar(calendarId: string): Promise<CalendarEvent[]>;
  eventsByAttendee(email: string): Promise<CalendarEvent[]>;

  putResource(resource: Resource): Promise<void>;
  getResource(id: string): Promise<Resource | null>;
  bookingsForResource(resourceId: string): Promise<ResourceBooking[]>;
  putBooking(booking: ResourceBooking): Promise<void>;
  removeBookingsForEvent(eventId: string): Promise<void>;

  setGrant(calendarId: string, grant: CalendarGrant): Promise<void>;
  grants(calendarId: string): Promise<CalendarGrant[]>;

  putReminder(reminder: Reminder): Promise<void>;
  dueReminders(now: Date): Promise<Reminder[]>;
  markReminderFired(eventId: string, fireAt: Date): Promise<void>;
}

/** SYS-CAL-007 — reliable reminder/notification delivery (email/in-app/push). */
export interface NotificationPort {
  notify(event: CalendarEvent, channel: 'email' | 'in_app' | 'push'): Promise<void>;
}

/** SYS-CAL-002 — iMIP transport for invitations/replies. */
export interface ImipPort {
  send(to: string[], subject: string, icalendar: string, method: string): Promise<void>;
}
