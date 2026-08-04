import { randomUUID } from 'node:crypto';
import type {
  CalendarRepo,
  Clock,
  IdGenerator,
  NotificationPort,
  ImipPort,
} from '../../ports/outbound/ports';
import type { CalendarEvent, Resource, ResourceBooking, Reminder } from '../../domain/event';
import type { CalendarGrant } from '../../domain/access';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

/**
 * Collision-resistant ids for DURABLE deployments. SequentialIds restarts its counter at 1 on
 * every process start, so over a persisted FileCalendarRepo a new event would mint an id that
 * collides with — and silently overwrites — an existing event (same failure class the mailbox,
 * chat, and work compositions guard against). Pair FileCalendarRepo with RandomIds, always.
 */
export class RandomIds implements IdGenerator {
  next(prefix: string): string {
    return `${prefix}-${randomUUID()}`;
  }
}

export class InMemoryCalendarRepo implements CalendarRepo {
  private events = new Map<string, CalendarEvent>();
  private resources = new Map<string, Resource>();
  private bookings: ResourceBooking[] = [];
  private grantsByCal = new Map<string, CalendarGrant[]>();
  private reminders: Reminder[] = [];

  async putEvent(event: CalendarEvent): Promise<void> {
    this.events.set(event.id, event);
  }
  async getEvent(id: string): Promise<CalendarEvent | null> {
    return this.events.get(id) ?? null;
  }
  async removeEvent(id: string): Promise<void> {
    this.events.delete(id);
  }
  async eventsByCalendar(calendarId: string): Promise<CalendarEvent[]> {
    return [...this.events.values()].filter((e) => e.calendarId === calendarId);
  }
  async eventsByAttendee(email: string): Promise<CalendarEvent[]> {
    return [...this.events.values()].filter(
      (e) => e.organizer === email || e.attendees.some((a) => a.email === email),
    );
  }

  async putResource(resource: Resource): Promise<void> {
    this.resources.set(resource.id, resource);
  }
  async getResource(id: string): Promise<Resource | null> {
    return this.resources.get(id) ?? null;
  }
  async bookingsForResource(resourceId: string): Promise<ResourceBooking[]> {
    return this.bookings.filter((b) => b.resourceId === resourceId);
  }
  async putBooking(booking: ResourceBooking): Promise<void> {
    this.bookings.push(booking);
  }
  async removeBookingsForEvent(eventId: string): Promise<void> {
    this.bookings = this.bookings.filter((b) => b.eventId !== eventId);
  }

  async setGrant(calendarId: string, grant: CalendarGrant): Promise<void> {
    const list = this.grantsByCal.get(calendarId) ?? [];
    const filtered = list.filter((g) => g.userId !== grant.userId);
    filtered.push(grant);
    this.grantsByCal.set(calendarId, filtered);
  }
  async grants(calendarId: string): Promise<CalendarGrant[]> {
    return this.grantsByCal.get(calendarId) ?? [];
  }

  async putReminder(reminder: Reminder): Promise<void> {
    this.reminders.push(reminder);
  }
  async dueReminders(now: Date): Promise<Reminder[]> {
    return this.reminders.filter((r) => !r.fired && r.fireAt.getTime() <= now.getTime());
  }
  async markReminderFired(eventId: string, fireAt: Date): Promise<void> {
    for (const r of this.reminders) {
      if (r.eventId === eventId && r.fireAt.getTime() === fireAt.getTime()) r.fired = true;
    }
  }
}

export class CapturingNotifications implements NotificationPort {
  readonly sent: { eventId: string; channel: string }[] = [];
  async notify(event: CalendarEvent, channel: 'email' | 'in_app' | 'push'): Promise<void> {
    this.sent.push({ eventId: event.id, channel });
  }
}

export class CapturingImip implements ImipPort {
  readonly messages: { to: string[]; subject: string; icalendar: string; method: string }[] = [];
  async send(to: string[], subject: string, icalendar: string, method: string): Promise<void> {
    this.messages.push({ to, subject, icalendar, method });
  }
}
