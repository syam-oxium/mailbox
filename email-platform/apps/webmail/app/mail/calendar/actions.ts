'use server';

import { revalidatePath } from 'next/cache';
import type { EventAttendee, UpdateEventPatch } from '@email-platform/calendar';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';

const CALENDAR_PATH = '/mail/calendar';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Map raw attendee emails to invitees that have not yet responded. */
function toAttendees(emails: string[] | undefined): EventAttendee[] {
  return (emails ?? []).map((email) => ({ email, partstat: 'NEEDS-ACTION' as const }));
}

/** Create a one-off or recurring event on the signed-in user's calendar. */
export async function createEvent(input: {
  summary: string;
  start: string;
  end: string;
  allDay?: boolean;
  location?: string;
  description?: string;
  /** A join URL attached to the event (e.g. a /meet/<code> meeting link). */
  conferencing?: string;
  rrule?: string;
  attendees?: string[];
}): Promise<{ ok: boolean; id?: string; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    const event = await platform.calendar.createEvent({
      calendarId: platform.calendarId,
      organizer: platform.owner,
      summary: input.summary,
      start: new Date(input.start),
      end: new Date(input.end),
      allDay: input.allDay,
      location: input.location,
      description: input.description,
      conferencing: input.conferencing,
      rrule: input.rrule,
      attendees: input.attendees,
    });
    revalidatePath(CALENDAR_PATH);
    return { ok: true, id: event.id };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Edit an event. scope 'single' (with occurrenceStart) splits one occurrence off a recurring
 * series; scope 'all' (default) edits the master. `rrule: null` clears recurrence.
 */
export async function updateEvent(
  id: string,
  patch: {
    summary?: string;
    start?: string;
    end?: string;
    allDay?: boolean;
    location?: string;
    description?: string;
    rrule?: string | null;
    attendees?: string[];
    reminderMinutes?: number[];
    conferencing?: string;
  },
  scope?: 'all' | 'single',
  occurrenceStart?: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    // Translate only the keys the caller supplied so omitted fields keep their prior value.
    const servicePatch: UpdateEventPatch = {
      ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
      ...(patch.location !== undefined ? { location: patch.location } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.allDay !== undefined ? { allDay: patch.allDay } : {}),
      ...(patch.conferencing !== undefined ? { conferencing: patch.conferencing } : {}),
      ...(patch.start !== undefined ? { start: new Date(patch.start) } : {}),
      ...(patch.end !== undefined ? { end: new Date(patch.end) } : {}),
      ...(patch.attendees !== undefined ? { attendees: toAttendees(patch.attendees) } : {}),
      ...(patch.reminderMinutes !== undefined ? { reminderMinutes: patch.reminderMinutes } : {}),
      ...(patch.rrule !== undefined ? { rrule: patch.rrule } : {}),
    };
    await platform.calendar.updateEvent(
      id,
      servicePatch,
      scope ?? 'all',
      occurrenceStart ? new Date(occurrenceStart) : undefined,
    );
    revalidatePath(CALENDAR_PATH);
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Delete an event. scope 'single' (with occurrenceStart) removes just one occurrence; scope 'all'
 * (default) cancels the event.
 */
export async function deleteEvent(
  id: string,
  scope?: 'all' | 'single',
  occurrenceStart?: string,
): Promise<{ ok: boolean }> {
  if (!getActor()) return { ok: false };
  try {
    await platform.calendar.deleteEvent(
      platform.owner,
      id,
      scope ?? 'all',
      occurrenceStart ? new Date(occurrenceStart) : undefined,
    );
    revalidatePath(CALENDAR_PATH);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * Send an iTIP REQUEST invitation for an event. This calls calendar.invite(id), which builds the
 * .ics and hands it to the iMIP port. Real email delivery of that .ics is a follow-up — for now the
 * invitation is only captured by the port, not sent to attendees' inboxes.
 */
export async function sendInvite(id: string): Promise<{ ok: boolean; message?: string }> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.calendar.invite(id);
    revalidatePath(CALENDAR_PATH);
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}
