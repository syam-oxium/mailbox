import { parseICalendar } from '@email-platform/calendar';
import type { AttachmentBlobStore, AttachmentMeta } from '@email-platform/mailbox';

/**
 * Server-only helpers that turn a `text/calendar` (.ics) email attachment into a display-ready
 * invitation view-model. Parsing reuses the calendar service's RFC-5545 parser so the card and the
 * event that lands in the calendar are derived from the SAME parse — no drift. Never import this from
 * a client component: `@email-platform/calendar` re-exports a file-backed repo that pulls in node:fs.
 */

/** One guest row on the invite card. */
export interface InviteGuestVM {
  email: string;
  name?: string;
  partstat: string;
  isOrganizer: boolean;
  isYou: boolean;
}

/** A calendar invitation extracted from an email attachment. `start`/`end` are ISO strings. */
export interface CalendarInviteVM {
  attachmentId: string;
  /** iTIP method, if the VCALENDAR declared one (REQUEST | REPLY | CANCEL | PUBLISH). */
  method?: string;
  uid: string;
  title: string;
  startIso: string;
  endIso: string;
  allDay: boolean;
  location?: string;
  meetingLink?: string;
  notes?: string;
  organizer?: { email: string; name?: string };
  guests: InviteGuestVM[];
  /** The occurrence's end is in the past. */
  expired: boolean;
  /** The viewer's own participation status, when they are on the guest list. */
  yourResponse?: string;
}

/** True when an attachment is a calendar invite by declared type or `.ics` filename. */
export function isCalendarInvite(contentType: string, filename: string): boolean {
  const ct = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  return ct === 'text/calendar' || ct === 'application/ics' || /\.ics$/i.test(filename);
}

const URL_RE = /https?:\/\/[^\s<>"']+/i;

/** First http(s) URL found across the given texts — used to surface a video-meeting link. */
function firstUrl(...texts: (string | undefined)[]): string | undefined {
  for (const t of texts) {
    const m = t ? URL_RE.exec(t) : null;
    if (m) return m[0];
  }
  return undefined;
}

/**
 * Parse `.ics` text into a {@link CalendarInviteVM}, or `null` when it is not a usable VEVENT. Pure
 * and deterministic given `now` (passed in so callers stay testable).
 */
export function buildInviteVM(
  icsText: string,
  attachmentId: string,
  viewerEmail: string,
  now: Date,
): CalendarInviteVM | null {
  let parsed;
  try {
    parsed = parseICalendar(icsText);
  } catch {
    return null;
  }
  const { event: ve, method } = parsed;
  const viewer = viewerEmail.toLowerCase();

  const guests: InviteGuestVM[] = (ve.attendees ?? []).map((a) => ({
    email: a.email,
    name: a.cn,
    partstat: a.partstat ?? 'NEEDS-ACTION',
    isOrganizer: !!ve.organizer && a.email.toLowerCase() === ve.organizer.toLowerCase(),
    isYou: a.email.toLowerCase() === viewer,
  }));

  return {
    attachmentId,
    method,
    uid: ve.uid,
    title: ve.summary || '(No title)',
    startIso: ve.start.toISOString(),
    endIso: ve.end.toISOString(),
    allDay: ve.allDay ?? false,
    location: ve.location,
    meetingLink: firstUrl(ve.location, ve.description),
    notes: ve.description,
    organizer: ve.organizer ? { email: ve.organizer, name: ve.organizerName } : undefined,
    guests,
    expired: ve.end.getTime() < now.getTime(),
    yourResponse: guests.find((g) => g.isYou)?.partstat,
  };
}

/** The slice of a stored calendar event the invite card needs to overlay a saved RSVP. */
export interface StoredInviteEvent {
  attendees: readonly { email: string; partstat: string }[];
}

/**
 * Overlay the viewer's STORED participation status (from their calendar) onto a parsed invite VM. The
 * `.ics` bytes on the email are immutable, so after an RSVP the card would otherwise keep rendering
 * the original "NEEDS-ACTION" forever. Pure — returns a new VM (or the input when nothing changes).
 */
export function overlayStoredResponse(
  vm: CalendarInviteVM,
  stored: StoredInviteEvent | undefined,
  viewerEmail: string,
): CalendarInviteVM {
  const viewer = viewerEmail.toLowerCase();
  const mine = stored?.attendees.find((a) => a.email.toLowerCase() === viewer);
  if (!mine || mine.partstat === 'NEEDS-ACTION') return vm;
  return {
    ...vm,
    yourResponse: mine.partstat,
    guests: vm.guests.map((g) => (g.isYou ? { ...g, partstat: mine.partstat } : g)),
  };
}

/**
 * Build invitation cards for every calendar attachment on a message, reading the `.ics` bytes from the
 * blob store. Shared by every reading surface (the folder split-pane and the standalone thread route)
 * so the invite card renders consistently wherever a message is shown.
 *
 * Deduped by event UID: providers (Google especially) attach the SAME invitation twice — a
 * `text/calendar` MIME part AND an `application/ics` file — which would otherwise render two identical
 * cards. The first parse of a UID wins.
 *
 * `storedEventByUid` (optional) resolves the viewer's stored calendar event for a UID so a saved RSVP
 * overlays the card (see {@link overlayStoredResponse}).
 */
export async function invitesForAttachments(
  blobs: AttachmentBlobStore,
  attachments: readonly AttachmentMeta[] | undefined,
  viewer: string,
  now: Date,
  storedEventByUid?: (uid: string) => Promise<StoredInviteEvent | undefined>,
): Promise<CalendarInviteVM[]> {
  const out: CalendarInviteVM[] = [];
  const seenUids = new Set<string>();
  for (const a of attachments ?? []) {
    if (!isCalendarInvite(a.contentType, a.filename)) continue;
    const blob = await blobs.get(a.blobId);
    if (!blob) continue;
    const vm = buildInviteVM(new TextDecoder().decode(blob.bytes), a.id, viewer, now);
    if (!vm || seenUids.has(vm.uid)) continue;
    seenUids.add(vm.uid);
    const stored = storedEventByUid ? await storedEventByUid(vm.uid) : undefined;
    out.push(overlayStoredResponse(vm, stored, viewer));
  }
  return out;
}
