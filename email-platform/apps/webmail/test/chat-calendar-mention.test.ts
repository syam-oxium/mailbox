import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mock the composition root: stubbed chat + calendar services, identity roster, owner. ─────────
const actor = vi.fn();
const owner = 'me@acme.com';
const sendMessageFn = vi.fn();
const getConversationFn = vi.fn();
const createEventFn = vi.fn();
const listUsersFn = vi.fn();

vi.mock('@app/lib/session', () => ({
  getActor: () => actor(),
}));

vi.mock('@app/lib/platform', () => ({
  platform: {
    owner: 'me@acme.com',
    calendarId: 'cal:me@acme.com',
    identity: { service: { listUsers: () => listUsersFn() } },
    chat: {
      sendMessage: (...args: unknown[]) => sendMessageFn(...args),
      getConversation: (...args: unknown[]) => getConversationFn(...args),
    },
    calendar: {
      createEvent: (...args: unknown[]) => createEventFn(...args),
    },
  },
}));

// Upload-token verification is out of scope here; no attachments ride on these sends.
vi.mock('@app/lib/chat-attachment-refs', () => ({ buildAttachments: () => [] }));

// revalidatePath is a no-op in tests (it throws outside a request scope otherwise).
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

import { sendChatMessage } from '@app/app/mail/chats/actions';

const signedIn = { userId: 'u1', email: owner, roles: [], phishingResistant: true };

/** A valid timed mention: today 14:00 local, 30 minutes. */
function timedMention() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 14, 0, 0, 0);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    allDay: false,
    label: 'Fri, 8 Aug 2026, 2:00 PM',
    start,
    end,
  };
}

beforeEach(() => {
  actor.mockReset();
  sendMessageFn.mockReset();
  getConversationFn.mockReset();
  createEventFn.mockReset();
  listUsersFn.mockReset();
  actor.mockReturnValue(signedIn);
  listUsersFn.mockResolvedValue([{ email: owner }]);
  sendMessageFn.mockResolvedValue({ id: 'msg1' });
  getConversationFn.mockResolvedValue({ id: 'channel:general', kind: 'channel', name: 'general' });
  createEventFn.mockResolvedValue({ id: 'evt1' });
});

describe('sendChatMessage with a "/calendar" mention', () => {
  it('sends the message AND creates a timed event on the sender calendar with a 10-min reminder', async () => {
    const m = timedMention();
    const res = await sendChatMessage('channel:general', `Review contract 📅 ${m.label}`, {
      calendarMention: { startIso: m.startIso, endIso: m.endIso, allDay: false, label: m.label },
    });
    expect(res).toEqual({ ok: true, calendarEventId: 'evt1' });
    expect(sendMessageFn).toHaveBeenCalledTimes(1);
    expect(createEventFn).toHaveBeenCalledWith({
      calendarId: 'cal:me@acme.com',
      organizer: owner,
      summary: 'Review contract',
      description: 'Created from your chat message in #general.',
      start: m.start,
      end: m.end,
      allDay: false,
      reminderMinutes: [10],
    });
  });

  it('creates an all-day event with the 9:00-that-morning reminder offset', async () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
    const res = await sendChatMessage('channel:general', 'Pay rent 📅 Sun, 10 Aug 2026', {
      calendarMention: {
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        allDay: true,
        label: 'Sun, 10 Aug 2026',
      },
    });
    expect(res.ok).toBe(true);
    const input = createEventFn.mock.calls[0]?.[0] as {
      allDay: boolean;
      reminderMinutes: number[];
    };
    expect(input.allDay).toBe(true);
    // Negative minutes = AFTER the local-midnight start: 9:00 that morning.
    expect(input.reminderMinutes).toEqual([-540]);
  });

  it('derives the event title from the message: 📅 token stripped, block prefix stripped, truncated', async () => {
    const m = timedMention();
    await sendChatMessage('channel:general', `# Contract review 📅 ${m.label}\nDetails below`, {
      format: 'markdown',
      calendarMention: { startIso: m.startIso, endIso: m.endIso, allDay: false, label: m.label },
    });
    const input = createEventFn.mock.calls[0]?.[0] as { summary: string };
    expect(input.summary).toBe('Contract review');

    createEventFn.mockClear();
    await sendChatMessage('channel:general', `📅 ${m.label}`, {
      calendarMention: { startIso: m.startIso, endIso: m.endIso, allDay: false, label: m.label },
    });
    expect((createEventFn.mock.calls[0]?.[0] as { summary: string }).summary).toBe('Chat reminder');
  });

  it('still sends the message when event creation fails — ok with a warning', async () => {
    createEventFn.mockRejectedValue(new Error('calendar exploded'));
    const m = timedMention();
    const res = await sendChatMessage('channel:general', 'hello 📅 date', {
      calendarMention: { startIso: m.startIso, endIso: m.endIso, allDay: false, label: m.label },
    });
    expect(sendMessageFn).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    expect(res.message).toContain('calendar exploded');
  });

  it('rejects an unreadable or inverted mention without touching the calendar', async () => {
    const bad = await sendChatMessage('channel:general', 'hi', {
      calendarMention: { startIso: 'nope', endIso: 'nah', allDay: false, label: 'x' },
    });
    expect(bad.ok).toBe(true);
    expect(bad.message).toContain('could not be read');

    const m = timedMention();
    const inverted = await sendChatMessage('channel:general', 'hi', {
      calendarMention: { startIso: m.endIso, endIso: m.startIso, allDay: false, label: m.label },
    });
    expect(inverted.ok).toBe(true);
    expect(inverted.message).toContain('invalid');
    expect(createEventFn).not.toHaveBeenCalled();
  });

  it('a plain send never touches the calendar', async () => {
    const res = await sendChatMessage('channel:general', 'no dates here');
    expect(res).toEqual({ ok: true });
    expect(createEventFn).not.toHaveBeenCalled();
    expect(getConversationFn).not.toHaveBeenCalled();
  });
});
