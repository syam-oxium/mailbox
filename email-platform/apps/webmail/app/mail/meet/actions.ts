'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { externalOriginFromHeaders } from '@app/lib/request-origin';
import {
  buildClaims,
  generateMeetingCode,
  meetingConversationId,
  normalizeMeetingCode,
  signTicket,
  type Meeting,
} from '@email-platform/huddle';
import {
  TICKET_TTL_MS,
  iceServers,
  ticketSecret,
  wsUrl,
  type HuddleTicket,
} from '../chats/huddle/ticket-env';

/**
 * Standalone-meeting server actions (Meet-style, CAP-HDL): create a meeting link for later, start
 * an instant meeting, schedule one on the calendar, resolve a pasted code/link, and mint the
 * signed-in member's join ticket. Every action is `getActor()`-gated — outside guests never touch
 * these; their (name-gated, code-gated) ticket mint is the public `app/api/meet/ticket` route.
 * A meeting's huddle lives at conversation id `meeting:<code>` and always uses the SFU (`channel`
 * kind), so the whole existing gateway/media stack is reused unchanged.
 */

const MEET_PATH = '/mail/meet';
/** Max attempts to mint an unused code before giving up (collisions are ~impossible at 26^10). */
const CODE_MINT_ATTEMPTS = 5;
/** Cap on a meeting title (UI + store hygiene). */
const MEETING_TITLE_MAX = 120;

/** The client-facing view of a meeting: identity + both join surfaces. */
export interface MeetingView {
  code: string;
  title?: string;
  createdBy: string;
  createdAt: string;
  scheduledFor?: string;
  /** The signed-in member's room path (`/mail/meet/<code>`). */
  path: string;
  /** The shareable ABSOLUTE link that also works for outside guests (`https://…/meet/<code>`). */
  shareUrl: string;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/** The absolute guest-capable share link for a meeting code (works for members too). */
function shareUrlFor(code: string): string {
  return `${externalOriginFromHeaders(headers())}/meet/${code}`;
}

function toView(meeting: Meeting): MeetingView {
  return {
    code: meeting.code,
    ...(meeting.title !== undefined ? { title: meeting.title } : {}),
    createdBy: meeting.createdBy,
    createdAt: meeting.createdAt,
    ...(meeting.scheduledFor !== undefined ? { scheduledFor: meeting.scheduledFor } : {}),
    path: `${MEET_PATH}/${meeting.code}`,
    shareUrl: shareUrlFor(meeting.code),
  };
}

/** Mint a fresh unused meeting code (the repo check makes collisions impossible in practice). */
async function mintUnusedCode(): Promise<string> {
  for (let attempt = 0; attempt < CODE_MINT_ATTEMPTS; attempt += 1) {
    const code = generateMeetingCode();
    if (!(await platform.meetings.getByCode(code))) return code;
  }
  throw new Error('Could not allocate a meeting code.');
}

/**
 * Create a meeting — the one write path behind "create a link for later", "start an instant
 * meeting" (the caller navigates straight into the room), and "schedule" (pass `scheduledFor`).
 */
export async function createMeeting(input?: {
  title?: string;
  scheduledFor?: string;
}): Promise<{ ok: boolean; meeting?: MeetingView; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const title = input?.title?.trim().slice(0, MEETING_TITLE_MAX);
    const scheduledFor = input?.scheduledFor?.trim();
    if (scheduledFor && Number.isNaN(new Date(scheduledFor).getTime())) {
      return { ok: false, message: 'Pick a valid date and time.' };
    }
    const meeting: Meeting = {
      code: await mintUnusedCode(),
      ...(title ? { title } : {}),
      createdBy: actor.email,
      createdAt: new Date().toISOString(),
      ...(scheduledFor ? { scheduledFor } : {}),
    };
    await platform.meetings.save(meeting);
    revalidatePath(MEET_PATH);
    return { ok: true, meeting: toView(meeting) };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Schedule a meeting: create the meeting AND a calendar event on the organizer's calendar carrying
 * the share link as the event's conferencing URL (attendees get the normal invite flow). The
 * meeting works even if the calendar write fails — the link is the source of truth.
 */
export async function scheduleMeeting(input: {
  title: string;
  start: string;
  end: string;
  attendees?: string[];
}): Promise<{ ok: boolean; meeting?: MeetingView; eventId?: string; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  const title = input.title.trim();
  if (!title) return { ok: false, message: 'Give the meeting a title.' };
  const start = new Date(input.start);
  const end = new Date(input.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return { ok: false, message: 'Pick a valid start and end time.' };
  }
  const created = await createMeeting({ title, scheduledFor: start.toISOString() });
  if (!created.ok || !created.meeting) return created;
  try {
    const event = await platform.calendar.createEvent({
      calendarId: platform.calendarId,
      organizer: platform.owner,
      summary: title,
      start,
      end,
      conferencing: created.meeting.shareUrl,
      description: `Join the meeting: ${created.meeting.shareUrl}`,
      attendees: input.attendees,
    });
    revalidatePath('/mail/calendar');
    return { ok: true, meeting: created.meeting, eventId: event.id };
  } catch (error: unknown) {
    // The meeting itself exists and is joinable; surface the calendar failure without undoing it.
    return {
      ok: true,
      meeting: created.meeting,
      message: `Meeting created, but the calendar event failed: ${getErrorMessage(error)}`,
    };
  }
}

/**
 * Resolve whatever the user typed into the "enter a code or link" box to an existing meeting.
 * Never leaks which codes exist beyond yes/no — and only to signed-in users.
 */
export async function resolveMeeting(
  input: string,
): Promise<{ ok: boolean; meeting?: MeetingView; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  const code = normalizeMeetingCode(input);
  if (!code) return { ok: false, message: 'That does not look like a meeting code or link.' };
  try {
    const meeting = await platform.meetings.getByCode(code);
    if (!meeting) return { ok: false, message: 'No meeting found for that code.' };
    return { ok: true, meeting: toView(meeting) };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/**
 * Mint the signed-in member's ticket for a meeting's huddle. Any org member with the code may join
 * (the code IS the invitation — same model as Meet inside an org); guests go through the public
 * name-gated route instead. Kind is always `channel`: meetings are multi-party via the SFU.
 */
export async function mintMeetingTicket(
  codeInput: string,
): Promise<{ ok: boolean; ticket?: HuddleTicket; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  const code = normalizeMeetingCode(codeInput);
  if (!code) return { ok: false, message: 'Invalid meeting code.' };
  try {
    const meeting = await platform.meetings.getByCode(code);
    if (!meeting) return { ok: false, message: 'This meeting does not exist.' };
    const now = Date.now();
    const claims = buildClaims(actor.email, meetingConversationId(code), now, TICKET_TTL_MS);
    const token = signTicket(claims, ticketSecret());
    return {
      ok: true,
      ticket: {
        token,
        wsUrl: wsUrl(),
        iceServers: iceServers(actor.email, now),
        kind: 'channel',
      },
    };
  } catch {
    // Never surface the secret-config error text to the client — a generic failure is enough.
    return { ok: false, message: 'Could not join the meeting.' };
  }
}
