import { serializeICalendar, type VEvent } from '@email-platform/calendar';
import { isSafeLinkUrl } from '@email-platform/ui';

/**
 * Pure builder for the `text/calendar` (.ics) payload of a chat "event" attachment (S9). Kept separate
 * from the server action so the validation + RFC-5545 serialization is unit-testable WITHOUT the
 * composition root: the action supplies the organizer (ALWAYS `platform.owner`) and a fresh UID, then
 * stores the bytes + mints an upload token. This module imports no Node built-ins or platform code —
 * only the calendar serializer and the shared link-scheme guard — so it stays trivially pure/testable.
 */

/** Raw event fields collected by the compose modal. Times are ISO-8601 instants from the client. */
export interface EventDraftInput {
  title: string;
  /** Event start as an ISO-8601 instant (the modal converts its local datetime input to ISO). */
  startIso: string;
  /** Event end as an ISO-8601 instant; must be at or after {@link startIso}. */
  endIso: string;
  /** Optional physical location OR meeting URL — scheme-guarded when present. */
  location?: string;
  /** Optional free-text notes → the VEVENT DESCRIPTION. */
  notes?: string;
  /** Optional raw guests text (comma / newline / semicolon / space separated emails). */
  guests?: string;
}

export type BuildEventIcsResult =
  { ok: true; ics: string; filename: string; title: string } | { ok: false; message: string };

/** Hard cap on parsed guests so a pasted address book can't bloat the stored invite. */
const MAX_GUESTS = 50;

/** Split the raw guests field into a de-duplicated list of email-like tokens (first-seen order kept). */
export function parseGuests(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of raw.split(/[\s,;]+/)) {
    const email = token.trim();
    if (!email || !email.includes('@')) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(email);
    if (out.length >= MAX_GUESTS) break;
  }
  return out;
}

/** A filesystem/attachment-safe `<title>.ics` name (control + path chars folded to '-'). */
function icsFilename(title: string): string {
  const base = title
    .trim()
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${base || 'event'}.ics`;
}

/**
 * Validate the draft and serialize it to an iCalendar REQUEST. Rules (the send-time trust boundary):
 *  - title must be non-empty,
 *  - start/end must both parse and end must be at or after start,
 *  - a location/meeting link, when present, must pass the shared `isSafeLinkUrl` scheme guard.
 * `organizer` is the signed-in user (never client-supplied) and is also emitted as an ACCEPTED attendee
 * so the invite card always has at least one guest row. `uid` is injected so the caller owns id
 * generation (deterministic in tests). Returns a discriminated result — never throws on bad input.
 */
export function buildEventIcs(
  input: EventDraftInput,
  organizer: string,
  organizerName: string | undefined,
  uid: string,
): BuildEventIcsResult {
  const title = (input.title ?? '').trim();
  if (!title) return { ok: false, message: 'Add a title for the event.' };

  const start = new Date(input.startIso);
  const end = new Date(input.endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { ok: false, message: 'Add a valid start and end time.' };
  }
  if (end.getTime() < start.getTime()) {
    return { ok: false, message: 'The event cannot end before it starts.' };
  }

  const location = (input.location ?? '').trim();
  if (location && !isSafeLinkUrl(location)) {
    return { ok: false, message: 'That location link is not allowed.' };
  }
  const notes = (input.notes ?? '').trim();
  const orgLower = organizer.toLowerCase();
  const guests = parseGuests(input.guests).filter((e) => e.toLowerCase() !== orgLower);

  const vevent: VEvent = {
    uid,
    summary: title,
    start,
    end,
    organizer,
    ...(organizerName ? { organizerName } : {}),
    ...(location ? { location } : {}),
    ...(notes ? { description: notes } : {}),
    attendees: [
      { email: organizer, partstat: 'ACCEPTED', ...(organizerName ? { cn: organizerName } : {}) },
      ...guests.map((email) => ({ email, partstat: 'NEEDS-ACTION' as const })),
    ],
    sequence: 0,
  };

  return {
    ok: true,
    ics: serializeICalendar(vevent, 'REQUEST'),
    filename: icsFilename(title),
    title,
  };
}
