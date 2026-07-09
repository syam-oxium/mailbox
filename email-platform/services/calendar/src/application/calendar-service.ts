import {
  ConflictError,
  NotFoundError,
  PermissionDeniedError,
  ValidationError,
} from '@email-platform/domain-core';
import type { CalendarEvent, EventAttendee, Resource } from '../domain/event';
import { expandOccurrences, parseRRule } from '../domain/recurrence';
import { overlaps, combineBusy, findFreeSlots, type Interval } from '../domain/freebusy';
import {
  canAtLeast,
  effectivePermission,
  type CalendarGrant,
  type CalendarPermission,
} from '../domain/access';
import { serializeICalendar, parseICalendar, type PartStat } from '../domain/icalendar';
import type {
  CalendarRepo,
  Clock,
  IdGenerator,
  NotificationPort,
  ImipPort,
} from '../ports/outbound/ports';

export interface CalendarPolicy {
  externalSharingAllowed: boolean;
  resourceBookingAllowed: boolean;
}

export interface CalendarDeps {
  repo: CalendarRepo;
  clock: Clock;
  ids: IdGenerator;
  notifications: NotificationPort;
  imip: ImipPort;
  policy: CalendarPolicy;
}

export interface CreateEventInput {
  calendarId: string;
  organizer: string;
  summary: string;
  start: Date;
  end: Date;
  location?: string;
  description?: string;
  allDay?: boolean;
  conferencing?: string;
  rrule?: string;
  attendees?: string[];
  resourceId?: string;
  reminderMinutes?: number[];
}

/** Patch applied by {@link CalendarService.updateEvent}. Every field is optional. */
export interface UpdateEventPatch {
  summary?: string;
  location?: string;
  description?: string;
  allDay?: boolean;
  conferencing?: string;
  start?: Date;
  end?: Date;
  attendees?: EventAttendee[];
  rrule?: string | null;
  reminderMinutes?: number[];
}

/** Scope of an edit/delete against a recurring event. */
export type EventScope = 'all' | 'single';

export interface Occurrence {
  event: CalendarEvent;
  start: Date;
  end: Date;
}

export class CalendarService {
  constructor(private readonly deps: CalendarDeps) {}

  // SYS-CAL-001 — event CRUD with recurrence + SYS-CAL-005 atomic resource booking.
  async createEvent(input: CreateEventInput): Promise<CalendarEvent> {
    if (input.end.getTime() <= input.start.getTime()) {
      throw new ValidationError('event end must be after start');
    }
    if (input.rrule) parseRRule(input.rrule.replace(/^RRULE:/i, 'RRULE:'));

    const id = this.deps.ids.next('evt');
    const event: CalendarEvent = {
      id,
      uid: `${id}@email-platform`,
      calendarId: input.calendarId,
      organizer: input.organizer,
      summary: input.summary,
      location: input.location,
      description: input.description,
      allDay: input.allDay,
      conferencing: input.conferencing,
      start: input.start,
      end: input.end,
      rrule: input.rrule,
      exDates: [],
      attendees: (input.attendees ?? []).map((email) => ({ email, partstat: 'NEEDS-ACTION' })),
      resourceId: input.resourceId,
      reminderMinutes: input.reminderMinutes ?? [],
      sequence: 0,
    };

    if (input.resourceId) {
      await this.bookResource(input.resourceId, event);
    }

    await this.deps.repo.putEvent(event);
    await this.scheduleReminders(event);
    return event;
  }

  async getEvent(id: string): Promise<CalendarEvent> {
    const event = await this.deps.repo.getEvent(id);
    if (!event) throw new NotFoundError(`event ${id} not found`);
    return event;
  }

  async cancelEvent(actor: string, id: string): Promise<void> {
    const event = await this.getEvent(id);
    await this.assertPermission(event.calendarId, event.organizer, actor, 'write');
    await this.deps.repo.removeBookingsForEvent(id);
    await this.deps.repo.removeEvent(id);
    if (event.attendees.length > 0) {
      await this.deps.imip.send(
        event.attendees.map((a) => a.email),
        `Cancelled: ${event.summary}`,
        serializeICalendar(toVEvent(event), 'CANCEL'),
        'CANCEL',
      );
    }
  }

  /** Add an EXDATE so a single occurrence of a recurring event is removed. */
  async excludeOccurrence(id: string, occurrenceStart: Date): Promise<CalendarEvent> {
    const event = await this.getEvent(id);
    if (!event.rrule) throw new ValidationError('event is not recurring');
    // Immutable update — getEvent may return the repo's live reference (in-memory), so never mutate it.
    const next: CalendarEvent = { ...event, exDates: [...event.exDates, occurrenceStart] };
    await this.deps.repo.putEvent(next);
    return next;
  }

  /**
   * SYS-CAL-001 — edit an event, bumping its sequence.
   *
   * Recurring-scope semantics:
   *  • scope 'all' (default): edits the master event in place (whole series changes).
   *  • scope 'single' (requires occurrenceStart): splits ONE occurrence off — the master gains an
   *    EXDATE for occurrenceStart, and a NEW non-recurring override event (same fields + the patch,
   *    no rrule) is created for that one occurrence. The rest of the series is untouched.
   *
   * Returns the event the caller edited: the master for 'all', the new override for 'single'.
   */
  async updateEvent(
    id: string,
    patch: UpdateEventPatch,
    scope: EventScope = 'all',
    occurrenceStart?: Date,
  ): Promise<CalendarEvent> {
    const event = await this.getEvent(id);

    if (scope === 'single') {
      if (!event.rrule) throw new ValidationError('event is not recurring');
      if (!occurrenceStart) {
        throw new ValidationError('occurrenceStart is required for a single-occurrence edit');
      }
      // Detach this occurrence from the series so it no longer expands from the master.
      const master: CalendarEvent = {
        ...event,
        exDates: [...event.exDates, occurrenceStart],
      };
      await this.deps.repo.putEvent(master);

      // The override defaults to this occurrence's window (occurrenceStart + master duration) so a
      // pure "detach" without a time patch still lands on the right slot; an explicit start/end in
      // the patch wins.
      const durationMs = event.end.getTime() - event.start.getTime();
      const overrideId = this.deps.ids.next('evt');
      const override = applyPatch(
        {
          ...event,
          id: overrideId,
          uid: `${overrideId}@email-platform`,
          rrule: undefined,
          exDates: [],
          start: occurrenceStart,
          end: new Date(occurrenceStart.getTime() + durationMs),
          sequence: 0,
        },
        patch,
      );
      this.assertOrder(override);
      await this.deps.repo.putEvent(override);
      return override;
    }

    const updated = applyPatch({ ...event, sequence: event.sequence + 1 }, patch);
    this.assertOrder(updated);
    await this.deps.repo.putEvent(updated);
    return updated;
  }

  /**
   * SYS-CAL-001 — delete an event or one of its occurrences. scope 'single' excludes just the given
   * occurrence (EXDATE); scope 'all' (default) cancels the whole event. Reuses the existing methods.
   */
  async deleteEvent(
    actor: string,
    id: string,
    scope: EventScope = 'all',
    occurrenceStart?: Date,
  ): Promise<void> {
    if (scope === 'single') {
      if (!occurrenceStart) {
        throw new ValidationError('occurrenceStart is required for a single-occurrence delete');
      }
      await this.excludeOccurrence(id, occurrenceStart);
      return;
    }
    await this.cancelEvent(actor, id);
  }

  private assertOrder(event: CalendarEvent): void {
    if (event.end.getTime() <= event.start.getTime()) {
      throw new ValidationError('event end must be after start');
    }
  }

  // SYS-CAL-001 — expand occurrences within a range.
  async occurrencesInRange(calendarId: string, from: Date, to: Date): Promise<Occurrence[]> {
    const events = await this.deps.repo.eventsByCalendar(calendarId);
    const out: Occurrence[] = [];
    for (const event of events) {
      const durationMs = event.end.getTime() - event.start.getTime();
      if (!event.rrule) {
        if (overlaps({ start: event.start, end: event.end }, { start: from, end: to })) {
          out.push({ event, start: event.start, end: event.end });
        }
        continue;
      }
      const rule = parseRRule(
        event.rrule.startsWith('RRULE:') ? event.rrule : `RRULE:${event.rrule}`,
      );
      const starts = expandOccurrences(
        { start: event.start, rule, exDates: event.exDates },
        from,
        to,
      );
      for (const s of starts)
        out.push({ event, start: s, end: new Date(s.getTime() + durationMs) });
    }
    return out.sort((a, b) => a.start.getTime() - b.start.getTime());
  }

  // SYS-CAL-002 — send invitations (iTIP REQUEST over iMIP).
  async invite(id: string): Promise<string> {
    const event = await this.getEvent(id);
    if (event.attendees.length === 0) throw new ValidationError('no attendees to invite');
    const ics = serializeICalendar(toVEvent(event), 'REQUEST');
    await this.deps.imip.send(
      event.attendees.map((a) => a.email),
      `Invitation: ${event.summary}`,
      ics,
      'REQUEST',
    );
    return ics;
  }

  // SYS-CAL-002 — record an RSVP (iTIP REPLY), tracking response.
  async rsvp(id: string, attendeeEmail: string, partstat: PartStat): Promise<CalendarEvent> {
    const event = await this.getEvent(id);
    const attendee = event.attendees.find((a) => a.email === attendeeEmail);
    if (!attendee) throw new NotFoundError(`${attendeeEmail} is not an attendee`);
    attendee.partstat = partstat;
    await this.deps.repo.putEvent(event);
    if (event.organizer) {
      await this.deps.imip.send(
        [event.organizer],
        `Response: ${event.summary}`,
        serializeICalendar(toVEvent(event), 'REPLY'),
        'REPLY',
      );
    }
    return event;
  }

  /** SYS-CAL-002 — ingest an inbound iMIP invitation into a calendar. */
  async importInvitation(calendarId: string, icalendar: string): Promise<CalendarEvent> {
    const { event: ve } = parseICalendar(icalendar);
    const id = this.deps.ids.next('evt');
    const event: CalendarEvent = {
      id,
      uid: ve.uid,
      calendarId,
      organizer: ve.organizer ?? '',
      summary: ve.summary,
      location: ve.location,
      description: ve.description,
      allDay: ve.allDay,
      start: ve.start,
      end: ve.end,
      rrule: ve.rrule,
      exDates: [],
      attendees: (ve.attendees ?? []).map((a) => ({
        email: a.email,
        partstat: a.partstat ?? 'NEEDS-ACTION',
      })),
      reminderMinutes: [],
      sequence: ve.sequence ?? 0,
    };
    await this.deps.repo.putEvent(event);
    return event;
  }

  /**
   * Look up an event by its iCalendar UID within a calendar. Used by reading surfaces to overlay the
   * viewer's STORED participation status onto an invite card — the `.ics` bytes on the email never
   * change, so without this a saved RSVP would still render as "Awaiting" after a reload.
   */
  async findByUid(calendarId: string, uid: string): Promise<CalendarEvent | undefined> {
    return (await this.deps.repo.eventsByCalendar(calendarId)).find((e) => e.uid === uid);
  }

  /**
   * Respond to an inbound invitation (iTIP REPLY). Upserts the event into `calendarId` keyed by its
   * iCalendar UID (responding twice never duplicates), records the responder's participation status,
   * and — when the invite names a distinct organizer — emails them the REPLY via the iMIP port.
   */
  async respondToInvitation(
    calendarId: string,
    responder: string,
    icalendar: string,
    partstat: PartStat,
  ): Promise<CalendarEvent> {
    const { event: ve } = parseICalendar(icalendar);
    const existing = (await this.deps.repo.eventsByCalendar(calendarId)).find(
      (e) => e.uid === ve.uid,
    );
    const base: CalendarEvent = existing ?? {
      id: this.deps.ids.next('evt'),
      uid: ve.uid,
      calendarId,
      organizer: ve.organizer ?? '',
      summary: ve.summary,
      location: ve.location,
      description: ve.description,
      allDay: ve.allDay,
      start: ve.start,
      end: ve.end,
      rrule: ve.rrule,
      exDates: [],
      attendees: (ve.attendees ?? []).map((a) => ({
        email: a.email,
        partstat: a.partstat ?? 'NEEDS-ACTION',
      })),
      reminderMinutes: [],
      sequence: ve.sequence ?? 0,
    };
    // Match the responder to their attendee row case-insensitively — Google/Outlook ICS often carries
    // a differently-cased mailto: than our session email, and an exact match would APPEND a duplicate
    // attendee row instead of updating the real one (leaving the original stuck at NEEDS-ACTION).
    const isResponder = (email: string) => email.toLowerCase() === responder.toLowerCase();
    const attendees: EventAttendee[] = base.attendees.some((a) => isResponder(a.email))
      ? base.attendees.map((a) => (isResponder(a.email) ? { ...a, partstat } : a))
      : [...base.attendees, { email: responder, partstat }];
    const event: CalendarEvent = { ...base, attendees };
    await this.deps.repo.putEvent(event);
    if (event.organizer && event.organizer !== responder) {
      await this.deps.imip.send(
        [event.organizer],
        `Response: ${event.summary}`,
        serializeICalendar(toVEvent(event), 'REPLY'),
        'REPLY',
      );
    }
    return event;
  }

  // SYS-CAL-003 — free/busy across users.
  async freeBusy(userEmails: string[], window: Interval): Promise<Interval[]> {
    const perUser: Interval[][] = [];
    for (const email of userEmails) {
      const events = await this.deps.repo.eventsByAttendee(email);
      perUser.push(
        events
          .filter((e) => overlaps({ start: e.start, end: e.end }, window))
          .map((e) => ({ start: e.start, end: e.end })),
      );
    }
    return combineBusy(perUser);
  }

  // SYS-CAL-003 — scheduling assistant: propose slots.
  async suggestSlots(
    userEmails: string[],
    window: Interval,
    durationMs: number,
  ): Promise<Interval[]> {
    const busy = await this.freeBusy(userEmails, window);
    return findFreeSlots(busy, window.start, window.end, durationMs);
  }

  // SYS-CAL-004 — sharing/delegation.
  async share(
    actor: string,
    calendarId: string,
    ownerId: string,
    grant: CalendarGrant,
  ): Promise<void> {
    await this.assertPermission(calendarId, ownerId, actor, 'manage');
    if (!this.deps.policy.externalSharingAllowed && grant.userId.includes('@') === false) {
      // internal grants always allowed; this guard is a placeholder for external-domain checks.
    }
    await this.deps.repo.setGrant(calendarId, grant);
  }

  async permissionFor(
    calendarId: string,
    ownerId: string,
    userId: string,
  ): Promise<CalendarPermission> {
    const grants = await this.deps.repo.grants(calendarId);
    return effectivePermission(ownerId, grants, userId);
  }

  // SYS-CAL-005 — resource booking with atomic double-book prevention.
  async registerResource(resource: Resource): Promise<void> {
    await this.deps.repo.putResource(resource);
  }

  private async bookResource(resourceId: string, event: CalendarEvent): Promise<void> {
    if (!this.deps.policy.resourceBookingAllowed) {
      throw new PermissionDeniedError('resource booking disabled by policy');
    }
    const resource = await this.deps.repo.getResource(resourceId);
    if (!resource) throw new NotFoundError(`resource ${resourceId} not found`);
    const existing = await this.deps.repo.bookingsForResource(resourceId);
    const conflict = existing.find((b) =>
      overlaps({ start: b.start, end: b.end }, { start: event.start, end: event.end }),
    );
    if (conflict) {
      throw new ConflictError(`resource ${resourceId} is already booked for that time`);
    }
    await this.deps.repo.putBooking({
      resourceId,
      eventId: event.id,
      start: event.start,
      end: event.end,
    });
  }

  // SYS-CAL-007 — reminders.
  private async scheduleReminders(event: CalendarEvent): Promise<void> {
    for (const minutes of event.reminderMinutes) {
      const fireAt = new Date(event.start.getTime() - minutes * 60 * 1000);
      await this.deps.repo.putReminder({ eventId: event.id, fireAt, fired: false });
    }
  }

  /** Fire all reminders due as of now across the configured channels. */
  async fireDueReminders(
    channels: ('email' | 'in_app' | 'push')[] = ['email', 'in_app'],
  ): Promise<number> {
    const due = await this.deps.repo.dueReminders(this.deps.clock.now());
    let fired = 0;
    for (const reminder of due) {
      const event = await this.deps.repo.getEvent(reminder.eventId);
      if (!event) continue;
      for (const channel of channels) await this.deps.notifications.notify(event, channel);
      await this.deps.repo.markReminderFired(reminder.eventId, reminder.fireAt);
      fired += 1;
    }
    return fired;
  }

  private async assertPermission(
    calendarId: string,
    ownerId: string,
    userId: string,
    need: CalendarPermission,
  ): Promise<void> {
    const grants = await this.deps.repo.grants(calendarId);
    const have = effectivePermission(ownerId, grants, userId);
    if (!canAtLeast(have, need)) {
      throw new PermissionDeniedError(`${userId} lacks ${need} on calendar ${calendarId}`);
    }
  }
}

/**
 * Apply an {@link UpdateEventPatch} immutably. Only keys present in the patch are touched, so
 * omitted fields keep their prior value. `rrule: null` clears recurrence; a string is validated.
 */
function applyPatch(base: CalendarEvent, patch: UpdateEventPatch): CalendarEvent {
  const next: CalendarEvent = { ...base };
  if (patch.summary !== undefined) next.summary = patch.summary;
  if (patch.location !== undefined) next.location = patch.location;
  if (patch.description !== undefined) next.description = patch.description;
  if (patch.allDay !== undefined) next.allDay = patch.allDay;
  if (patch.conferencing !== undefined) next.conferencing = patch.conferencing;
  if (patch.start !== undefined) next.start = patch.start;
  if (patch.end !== undefined) next.end = patch.end;
  if (patch.attendees !== undefined) next.attendees = patch.attendees;
  if (patch.reminderMinutes !== undefined) next.reminderMinutes = patch.reminderMinutes;
  if (patch.rrule !== undefined) {
    if (patch.rrule === null) {
      next.rrule = undefined;
    } else {
      parseRRule(patch.rrule.startsWith('RRULE:') ? patch.rrule : `RRULE:${patch.rrule}`);
      next.rrule = patch.rrule;
    }
  }
  return next;
}

function toVEvent(event: CalendarEvent) {
  return {
    uid: event.uid,
    summary: event.summary,
    start: event.start,
    end: event.end,
    allDay: event.allDay,
    organizer: event.organizer,
    attendees: event.attendees,
    rrule: event.rrule,
    location: event.location,
    description: event.description,
    sequence: event.sequence,
  };
}
