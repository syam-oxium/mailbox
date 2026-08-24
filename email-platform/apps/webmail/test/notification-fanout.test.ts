// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createNotifications, SequentialIds } from '@email-platform/notifications';
import type { NotificationEvent } from '@email-platform/notifications';

/** Real notifications service behind the platform mock, so authorization is genuinely exercised. */
const state = {
  ntf: createNotifications({ ids: new SequentialIds() }),
  conversation: null as unknown,
  huddle: null as unknown,
  received: [] as string[],
};

vi.mock('@app/lib/platform', () => ({
  platform: {
    get notifications() {
      return state.ntf.service;
    },
    identity: {
      service: {
        listUsers: async () => [
          { email: 'me@acme.com', status: 'active' },
          { email: 'sam@acme.com', status: 'active' },
          { email: 'gone@acme.com', status: 'suspended' },
        ],
      },
    },
    chat: { getConversation: async () => state.conversation },
    huddle: { activeForConversation: async () => state.huddle },
  },
  mailboxFor: (email: string) => ({
    service: {
      receive: async () => {
        state.received.push(email);
        return { id: 'msg-1', threadId: 'thread-9' };
      },
    },
  }),
}));

vi.mock('@app/lib/metrics', () => ({
  metrics: { counter: () => ({ inc: () => undefined }) },
}));

import { fileInboundMessage } from '@app/lib/inbound-filing';
import { announceHuddleStarted, announceHuddleInvite } from '@app/lib/huddle-notifications';

/** Collect everything delivered to one user's transport. */
function inbox(email: string): NotificationEvent[] {
  const seen: NotificationEvent[] = [];
  state.ntf.service.subscribeFor(email, (e) => seen.push(e));
  return seen;
}
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  state.ntf = createNotifications({ ids: new SequentialIds() });
  state.conversation = null;
  state.huddle = null;
  state.received = [];
});

describe('new mail raises a notification for the recipient only', () => {
  it('publishes mail.received deep-linked to the thread', async () => {
    const mine = inbox('me@acme.com');
    const other = inbox('sam@acme.com');

    await fileInboundMessage(
      { from: 'jane.doe@partner.com', to: ['me@acme.com'], subject: 'Q3 numbers' },
      [],
    );
    await settle();

    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      kind: 'mail.received',
      title: 'Jane Doe',
      body: 'Q3 numbers',
      href: '/mail/thread/thread-9',
      tag: 'mail:thread-9',
    });
    expect(other).toHaveLength(0); // never addressed
  });

  it('a subject-less mail still reads sensibly', async () => {
    const mine = inbox('me@acme.com');
    await fileInboundMessage({ from: 'x@y.com', to: ['me@acme.com'], subject: '   ' }, []);
    await settle();
    expect(mine[0]?.body).toBe('(no subject)');
  });

  it('no notification for an address with no active mailbox', async () => {
    const ghost = inbox('gone@acme.com');
    const result = await fileInboundMessage({ from: 'x@y.com', to: ['gone@acme.com'] }, []);
    await settle();
    expect(result.dropped).toEqual(['gone@acme.com']);
    expect(ghost).toHaveLength(0);
  });
});

describe('huddle started in a chat or channel', () => {
  beforeEach(() => {
    state.conversation = {
      id: 'conv-1',
      kind: 'channel',
      name: 'general',
      memberEmails: ['me@acme.com', 'sam@acme.com', 'starter@acme.com'],
    };
  });

  it('notifies members who are NOT already in the call, with an auto-join link', async () => {
    state.huddle = {
      id: 'hud-1',
      participants: [{ email: 'starter@acme.com', leftAt: null }],
    };
    const mine = inbox('me@acme.com');
    const starter = inbox('starter@acme.com');

    await announceHuddleStarted('conv-1');
    await settle();

    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      kind: 'huddle.started',
      title: '#general',
      href: '/mail/chats?c=conv-1&huddle=1', // click joins the call directly
      tag: 'huddle:conv-1',
    });
    expect(starter).toHaveLength(0); // already in the huddle
  });

  it('someone who LEFT the huddle is notified again when it is re-announced', async () => {
    state.huddle = {
      id: 'hud-1',
      participants: [
        { email: 'starter@acme.com', leftAt: null },
        { email: 'me@acme.com', leftAt: '2026-08-24T09:00:00.000Z' },
      ],
    };
    const mine = inbox('me@acme.com');
    await announceHuddleStarted('conv-1');
    await settle();
    expect(mine).toHaveLength(1);
  });

  it('says nothing when the huddle has ENDED (no active huddle to join)', async () => {
    state.huddle = null;
    const mine = inbox('me@acme.com');
    await announceHuddleStarted('conv-1');
    await settle();
    expect(mine).toHaveLength(0);
  });
});

describe('being invited (rung) into a huddle', () => {
  it('notifies only the invited person, naming the inviter', async () => {
    state.conversation = {
      id: 'conv-1',
      kind: 'channel',
      name: 'general',
      memberEmails: ['me@acme.com', 'sam@acme.com'],
    };
    const target = inbox('me@acme.com');
    const bystander = inbox('sam@acme.com');

    await announceHuddleInvite('conv-1', 'sam.smith@acme.com', 'me@acme.com');
    await settle();

    expect(target).toHaveLength(1);
    expect(target[0]).toMatchObject({
      kind: 'huddle.invited',
      title: 'Sam Smith is inviting you to a huddle',
      body: 'Join the huddle in #general',
      href: '/mail/chats?c=conv-1&huddle=1',
    });
    expect(bystander).toHaveLength(0);
  });
});
