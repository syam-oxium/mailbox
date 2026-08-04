import { describe, it, expect, vi, beforeEach } from 'vitest';
import { isValidMeetingCode, verifyTicket, isGuestEmail } from '@email-platform/huddle';

/**
 * Layer-3 webmail MEETING integration (huddle meetings): the meet server actions mint meetings +
 * member tickets only for signed-in users, and the PUBLIC guest-ticket route enforces the
 * code + name contract, minting a `guest:true` ticket with a synthetic identity. Uses a REAL
 * `InMemoryMeetingRepo` and the REAL ticket crypto (`verifyTicket`) so what the actions sign is
 * exactly what the gateway will verify.
 */

const TICKET_SECRET = 'test-meet-ticket-secret';

// vi.mock factories are hoisted above module consts — vi.hoisted keeps these visible to them. The
// meetings repo is a tiny inline in-memory MeetingRepo (same contract as InMemoryMeetingRepo).
const { actor, meetings, createEventFn } = vi.hoisted(() => {
  const store = new Map<string, { code: string; createdBy: string; createdAt: string }>();
  return {
    actor: vi.fn(),
    meetings: {
      async save(m: { code: string; createdBy: string; createdAt: string }): Promise<void> {
        store.set(m.code, m);
      },
      async getByCode(code: string): Promise<unknown> {
        return store.get(code.trim().toLowerCase()) ?? null;
      },
      async list(): Promise<unknown[]> {
        return [...store.values()];
      },
    },
    createEventFn: vi.fn(),
  };
});

vi.mock('@app/lib/session', () => ({
  getActor: () => actor(),
}));

vi.mock('next/headers', () => ({
  headers: () => new Headers({ host: 'mail.acme.test' }),
}));

vi.mock('next/cache', () => ({
  revalidatePath: () => undefined,
}));

vi.mock('@app/lib/platform', () => ({
  ensureSeeded: async () => undefined,
  platform: {
    meetings,
    calendar: {
      createEvent: (...args: unknown[]) => createEventFn(...args),
    },
    get calendarId() {
      return 'cal:me@acme.com';
    },
    get owner() {
      return 'me@acme.com';
    },
  },
}));

import {
  createMeeting,
  resolveMeeting,
  mintMeetingTicket,
  scheduleMeeting,
} from '@app/app/mail/meet/actions';
import { POST as guestTicketPost } from '@app/app/api/meet/ticket/route';

const MEMBER = 'me@acme.com';
const signedIn = (email: string) => ({
  userId: 'u1',
  email,
  roles: [],
  phishingResistant: true,
});

function guestRequest(body: unknown): Request {
  return new Request('http://mail.acme.test/api/meet/ticket', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  actor.mockReset();
  createEventFn.mockReset();
  process.env.HUDDLE_TICKET_SECRET = TICKET_SECRET;
});

describe('meet server actions', () => {
  it('createMeeting requires a signed-in actor', async () => {
    actor.mockReturnValue(null);
    const result = await createMeeting();
    expect(result.ok).toBe(false);
    expect(result.meeting).toBeUndefined();
  });

  it('createMeeting mints a well-formed code and persists the meeting', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    const result = await createMeeting({ title: '  Design sync  ' });
    expect(result.ok).toBe(true);
    const meeting = result.meeting!;
    expect(isValidMeetingCode(meeting.code)).toBe(true);
    expect(meeting.title).toBe('Design sync');
    expect(meeting.shareUrl).toBe(`http://mail.acme.test/meet/${meeting.code}`);
    expect(await meetings.getByCode(meeting.code)).not.toBeNull();
  });

  it('resolveMeeting accepts a pasted full share URL and rejects unknown codes', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    const created = (await createMeeting()).meeting!;
    const resolved = await resolveMeeting(`https://mail.acme.test/meet/${created.code}`);
    expect(resolved.ok).toBe(true);
    expect(resolved.meeting?.code).toBe(created.code);

    const missing = await resolveMeeting('zzz-zzzz-zzz');
    expect(missing.ok).toBe(false);
  });

  it('mintMeetingTicket signs a member (non-guest) ticket bound to meeting:<code>', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    const created = (await createMeeting()).meeting!;
    const result = await mintMeetingTicket(created.code);
    expect(result.ok).toBe(true);
    expect(result.ticket?.kind).toBe('channel');

    const verified = verifyTicket(result.ticket!.token, TICKET_SECRET, Date.now());
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.claims.userEmail).toBe(MEMBER);
      expect(verified.claims.conversationId).toBe(`meeting:${created.code}`);
      expect(verified.claims.guest).toBeUndefined();
    }
  });

  it('mintMeetingTicket refuses unknown meetings and signed-out callers', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    expect((await mintMeetingTicket('zzz-zzzz-zzz')).ok).toBe(false);
    actor.mockReturnValue(null);
    expect((await mintMeetingTicket('abc-defg-hij')).ok).toBe(false);
  });

  it('scheduleMeeting creates the calendar event carrying the share link as conferencing', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    createEventFn.mockResolvedValue({ id: 'evt-1' });
    const result = await scheduleMeeting({
      title: 'Quarterly review',
      start: '2026-09-01T09:00:00.000Z',
      end: '2026-09-01T09:30:00.000Z',
    });
    expect(result.ok).toBe(true);
    expect(result.eventId).toBe('evt-1');
    expect(result.meeting?.scheduledFor).toBe('2026-09-01T09:00:00.000Z');
    expect(createEventFn).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: 'Quarterly review',
        conferencing: result.meeting!.shareUrl,
      }),
    );
  });
});

describe('public guest-ticket route (/api/meet/ticket)', () => {
  it('mints a guest ticket for a valid code + name', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    const created = (await createMeeting()).meeting!;

    const res = await guestTicketPost(guestRequest({ code: created.code, name: '  Priya  ' }));
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      guestEmail: string;
      name: string;
      ticket: { token: string; kind: string };
    };
    expect(data.ok).toBe(true);
    expect(isGuestEmail(data.guestEmail)).toBe(true);
    expect(data.name).toBe('Priya');
    expect(data.ticket.kind).toBe('channel');

    const verified = verifyTicket(data.ticket.token, TICKET_SECRET, Date.now());
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.claims.guest).toBe(true);
      expect(verified.claims.name).toBe('Priya');
      expect(verified.claims.userEmail).toBe(data.guestEmail);
      expect(verified.claims.conversationId).toBe(`meeting:${created.code}`);
    }
  });

  it('rejects a missing/blank name (400) — a guest cannot join anonymously', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    const created = (await createMeeting()).meeting!;
    const res = await guestTicketPost(guestRequest({ code: created.code, name: '   ' }));
    expect(res.status).toBe(400);
  });

  it('rejects unknown codes (404) and malformed codes (400)', async () => {
    expect((await guestTicketPost(guestRequest({ code: 'zzz-zzzz-zzz', name: 'X' }))).status).toBe(
      404,
    );
    expect((await guestTicketPost(guestRequest({ code: 'nope', name: 'X' }))).status).toBe(400);
  });
});
