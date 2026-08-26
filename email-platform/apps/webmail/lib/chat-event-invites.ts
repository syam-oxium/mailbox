import type { Attachment } from '@email-platform/chat';
import { platform } from './platform';
import { buildInviteVM, type CalendarInviteVM } from './calendar-invite';

/**
 * Build the display invitation for a chat "event" attachment (S9) by reading its stored `.ics` from the
 * shared blob store and parsing it with the calendar service's RFC-5545 parser — the SAME parse the mail
 * invite card uses, so the card and any calendar upsert never drift. Returns null for a non-event
 * attachment, a missing blob, or bytes that don't parse to a usable VEVENT (the row then falls back to a
 * plain download card). The blob key comes ONLY from the server-stored attachment, never a client value,
 * so this can't be steered to another subsystem's blob. Server-only: `platform`/`calendar-invite` pull
 * in node built-ins, so it is never imported from a client component.
 */
export async function buildChatEventInvite(
  attachment: Attachment,
  viewer: string,
  now: Date = new Date(),
): Promise<CalendarInviteVM | null> {
  if (attachment.kind !== 'event' || !attachment.storageKey) return null;
  const blob = await platform.blobs.get(attachment.storageKey);
  if (!blob) return null;
  return buildInviteVM(new TextDecoder().decode(blob.bytes), attachment.id, viewer, now);
}
