'use server';

import { revalidatePath } from 'next/cache';
import type { PartStat } from '@email-platform/calendar';
import { metrics } from '@email-platform/observability';
import { platform } from './platform';
import { getActor } from './session';
import { isCalendarInvite } from './calendar-invite';
import type { ActionResult } from './action-types';
import { threadHref } from '@app/lib/ui-helpers';

/** The three user-facing RSVP choices → their iCalendar participation statuses. */
const RESPONSES: Record<string, PartStat> = {
  yes: 'ACCEPTED',
  maybe: 'TENTATIVE',
  no: 'DECLINED',
};

export type InviteResponse = 'yes' | 'maybe' | 'no';

/**
 * RSVP to a calendar invitation attached to a received message. Re-reads the `.ics` bytes server-side
 * (never trusting a client-sent payload), upserts the event into the signed-in user's calendar, and
 * emails the organizer an iTIP REPLY via the wired iMIP port. Idempotent per (message, attachment):
 * responding again just updates the stored partstat and re-notifies.
 */
export async function respondToInvite(
  messageId: string,
  attachmentId: string,
  response: InviteResponse,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  const partstat = RESPONSES[response];
  if (!partstat) return { ok: false, message: 'Invalid response.' };

  const message = await platform.repo.getMessage(messageId);
  const meta = message?.attachments?.find((a) => a.id === attachmentId);
  if (!meta || !isCalendarInvite(meta.contentType, meta.filename)) {
    return { ok: false, message: 'Invitation not found.' };
  }
  const blob = await platform.blobs.get(meta.blobId);
  if (!blob) return { ok: false, message: 'Invitation content is unavailable.' };
  const ics = new TextDecoder().decode(blob.bytes);

  try {
    await platform.calendar.respondToInvitation(platform.calendarId, actor.email, ics, partstat);
    metrics.counter('calendar_invite_rsvp_total').inc();
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not respond.' };
  }

  if (message) revalidatePath(threadHref(message.threadId));
  revalidatePath('/mail/calendar');
  return { ok: true };
}
