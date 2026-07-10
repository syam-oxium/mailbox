import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import type { ConversationVM, MessageVM, OrgUserVM } from '@app/app/mail/chats/view-models';

// --- Mocks -------------------------------------------------------------------

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const sendChatMessage = vi.fn(async () => ({ ok: true }));
const replyInThread = vi.fn(async () => ({ ok: true, id: 'reply:new' }));
const listThreadAction = vi.fn(async () => ({
  ok: true,
  replies: [
    {
      id: 'r1',
      conversationId: 'channel:general',
      senderEmail: 'avery@acme.com',
      senderName: 'Avery Stone',
      body: 'First reply',
      createdAt: '2026-07-03T09:20:00.000Z',
      mine: false,
      reactions: [],
      threadParentId: 'm1',
    },
  ] as MessageVM[],
}));
const listUserThreadsAction = vi.fn(async () => ({
  ok: true,
  threads: [
    {
      parentId: 'm1',
      conversationId: 'channel:general',
      conversationTitle: 'general',
      conversationKind: 'channel' as const,
      senderName: 'Avery Stone',
      snippet: 'Morning!',
      replyCount: 2,
      lastReplyAt: '2026-07-03T09:25:00.000Z',
    },
  ],
}));
const setTypingAction = vi.fn(async (_id: string, _isTyping: boolean) => ({ ok: true }));
const heartbeatAction = vi.fn(async () => ({ ok: true }));

vi.mock('@app/app/mail/chats/actions', () => ({
  sendChatMessage: (...a: unknown[]) => sendChatMessage(...(a as [])),
  replyInThread: (...a: unknown[]) => replyInThread(...(a as [])),
  listThreadAction: (...a: unknown[]) => listThreadAction(...(a as [])),
  listUserThreadsAction: (...a: unknown[]) => listUserThreadsAction(...(a as [])),
  setTypingAction: (...a: unknown[]) => setTypingAction(...(a as [string, boolean])),
  heartbeatAction: (...a: unknown[]) => heartbeatAction(...(a as [])),
  setStarred: vi.fn(async () => ({ ok: true })),
  createChannel: vi.fn(async () => ({ ok: true, id: 'channel:new' })),
  startDm: vi.fn(async () => ({ ok: true, id: 'dm:a|b' })),
  addReaction: vi.fn(async () => ({ ok: true })),
  removeReaction: vi.fn(async () => ({ ok: true })),
  editMessage: vi.fn(async () => ({ ok: true })),
  deleteMessage: vi.fn(async () => ({ ok: true })),
  markReadAction: vi.fn(async () => ({ ok: true })),
  setChannelTopic: vi.fn(async () => ({ ok: true })),
  setChannelDescription: vi.fn(async () => ({ ok: true })),
  setChannelVisibility: vi.fn(async () => ({ ok: true })),
  renameChannel: vi.fn(async () => ({ ok: true })),
  archiveChannel: vi.fn(async () => ({ ok: true })),
  leaveChannel: vi.fn(async () => ({ ok: true })),
  joinChannel: vi.fn(async () => ({ ok: true })),
  addMembers: vi.fn(async () => ({ ok: true })),
  setChannelNotificationPref: vi.fn(async () => ({ ok: true })),
  setChannelMuted: vi.fn(async () => ({ ok: true })),
}));

// Controllable EventSource stub.
class MockEventSource {
  static last: MockEventSource | null = null;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  closed = false;
  constructor(public url: string) {
    MockEventSource.last = this;
  }
  close(): void {
    this.closed = true;
  }
  emit(data: string): void {
    this.onmessage?.({ data } as MessageEvent<string>);
  }
}

import { ChatsView } from '@app/app/mail/chats/chats-view';

const me = { name: 'Sam Rivera', email: 'sam@acme.com' };

function channel(id: string, title: string, extra: Partial<ConversationVM> = {}): ConversationVM {
  return {
    id,
    kind: 'channel',
    title,
    visibility: 'public',
    topic: '',
    description: '',
    peerEmail: '',
    memberEmails: [],
    memberCount: 0,
    isMember: true,
    createdBy: '',
    canDelete: false,
    hidden: false,
    starred: false,
    muted: false,
    notificationPref: 'all',
    unread: 0,
    mentions: 0,
    createdAt: '2026-07-01T09:00:00.000Z',
    ...extra,
  };
}

const dm: ConversationVM = {
  id: 'dm:sam|avery',
  kind: 'dm',
  title: 'Avery Stone',
  visibility: 'private',
  topic: '',
  description: '',
  peerEmail: 'avery@acme.com',
  memberEmails: ['sam@acme.com', 'avery@acme.com'],
  memberCount: 2,
  isMember: true,
  createdBy: '',
  canDelete: false,
  hidden: false,
  starred: false,
  muted: false,
  notificationPref: 'all',
  unread: 0,
  mentions: 0,
  createdAt: '2026-07-01T07:00:00.000Z',
};

const conversations: ConversationVM[] = [channel('channel:general', 'general'), dm];

const messages: MessageVM[] = [
  {
    id: 'm1',
    conversationId: 'channel:general',
    senderEmail: 'avery@acme.com',
    senderName: 'Avery Stone',
    body: 'Morning!',
    createdAt: '2026-07-03T09:14:00.000Z',
    mine: false,
    reactions: [],
    replyCount: 1,
    lastReplyAt: '2026-07-03T09:20:00.000Z',
  },
];

const orgUsers: OrgUserVM[] = [{ email: 'avery@acme.com', name: 'Avery Stone' }];

function renderChats(overrides: Partial<Parameters<typeof ChatsView>[0]> = {}) {
  return render(
    <TooltipProvider>
      <ChatsView
        me={me}
        conversations={conversations}
        activeId="channel:general"
        messages={messages}
        orgUsers={orgUsers}
        {...overrides}
      />
    </TooltipProvider>,
  );
}

function typingEnvelope(userEmail: string, isTyping: boolean, conversationId = 'channel:general') {
  return JSON.stringify({
    v: 1,
    type: 'typing',
    id: `t-${userEmail}-${isTyping}`,
    ts: '2026-07-03T09:21:00.000Z',
    conversationId,
    payload: { conversationId, userEmail, isTyping },
  });
}

function presenceEnvelope(userEmail: string, online: boolean) {
  return JSON.stringify({
    v: 1,
    type: 'presence',
    id: `p-${userEmail}-${online}`,
    ts: '2026-07-03T09:21:00.000Z',
    payload: { userEmail, online },
  });
}

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  sendChatMessage.mockClear();
  replyInThread.mockClear();
  listThreadAction.mockClear();
  listUserThreadsAction.mockClear();
  setTypingAction.mockClear();
  heartbeatAction.mockClear();
  MockEventSource.last = null;
  vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Phase 3 — thread panel', () => {
  it('opening a thread (N replies click) shows the parent and fetches its replies', async () => {
    renderChats();
    // The "1 reply" affordance under the parent opens the panel.
    fireEvent.click(screen.getByRole('button', { name: /1 reply/i }));

    const panel = await screen.findByRole('complementary', { name: 'Thread' });
    // Parent snippet is shown in the panel.
    expect(within(panel).getAllByText('Morning!').length).toBeGreaterThan(0);
    // Replies were fetched via the server action (parentId, conversationId).
    await waitFor(() => expect(listThreadAction).toHaveBeenCalledWith('m1', 'channel:general'));
    expect(await within(panel).findByText('First reply')).toBeInTheDocument();
  });

  it('sending a reply in the panel calls replyInThread', async () => {
    renderChats();
    fireEvent.click(screen.getByRole('button', { name: /1 reply/i }));
    const panel = await screen.findByRole('complementary', { name: 'Thread' });
    const composer = within(panel).getByLabelText('Reply…');
    fireEvent.change(composer, { target: { value: 'My reply' } });
    fireEvent.keyDown(composer, { key: 'Enter' });
    await waitFor(() => expect(replyInThread).toHaveBeenCalledWith('m1', 'My reply', undefined));
  });

  it('appends a live message.created reply for the open thread', async () => {
    renderChats();
    fireEvent.click(screen.getByRole('button', { name: /1 reply/i }));
    const panel = await screen.findByRole('complementary', { name: 'Thread' });
    await within(panel).findByText('First reply');
    act(() => {
      MockEventSource.last?.emit(
        JSON.stringify({
          v: 1,
          type: 'message.created',
          id: 'e-reply',
          ts: '2026-07-03T09:25:00.000Z',
          conversationId: 'channel:general',
          payload: {
            message: {
              id: 'r2',
              conversationId: 'channel:general',
              senderEmail: 'avery@acme.com',
              body: 'Live reply',
              createdAt: '2026-07-03T09:25:00.000Z',
              threadParentId: 'm1',
            },
          },
        }),
      );
    });
    expect(await within(panel).findByText('Live reply')).toBeInTheDocument();
  });

  it('closing the panel dismisses it', async () => {
    renderChats();
    fireEvent.click(screen.getByRole('button', { name: /1 reply/i }));
    const panel = await screen.findByRole('complementary', { name: 'Thread' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Close thread' }));
    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: 'Thread' })).not.toBeInTheDocument(),
    );
  });
});

describe('Phase 3 — Threads view', () => {
  it('opens the Threads view and lists participated threads', async () => {
    renderChats();
    fireEvent.click(screen.getByRole('button', { name: 'Threads' }));
    const view = await screen.findByRole('region', { name: 'Threads' });
    await waitFor(() => expect(listUserThreadsAction).toHaveBeenCalled());
    expect(await within(view).findByText(/Morning!/)).toBeInTheDocument();
  });
});

describe('Phase 3 — typing indicator', () => {
  it('an inbound typing SSE event shows "is typing"', async () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(typingEnvelope('avery@acme.com', true));
    });
    expect(await screen.findByText(/Avery Stone is typing/)).toBeInTheDocument();
  });

  it('does not show its own typing echo', () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(typingEnvelope('sam@acme.com', true));
    });
    expect(screen.queryByText(/is typing/)).not.toBeInTheDocument();
  });

  it('typing in the composer calls setTypingAction (debounced true on first keystroke)', async () => {
    renderChats();
    const composer = screen.getByLabelText('Message #general');
    fireEvent.change(composer, { target: { value: 'H' } });
    fireEvent.change(composer, { target: { value: 'He' } });
    fireEvent.change(composer, { target: { value: 'Hel' } });
    await waitFor(() => expect(setTypingAction).toHaveBeenCalledWith('channel:general', true));
    // Debounced: a single `true` for the run, not one per keystroke.
    const trueCalls = setTypingAction.mock.calls.filter((c) => c[1] === true);
    expect(trueCalls.length).toBe(1);
  });

  it('starts a presence heartbeat on mount', async () => {
    renderChats();
    await waitFor(() => expect(heartbeatAction).toHaveBeenCalled());
  });
});

describe('Phase 3 — presence dots', () => {
  it('a presence online event renders a dot on that user’s DM row', async () => {
    renderChats();
    const dmsRegion = screen.getByRole('region', { name: 'Direct messages' });
    // Before the event: the peer is offline → the dot announces "offline".
    expect(within(dmsRegion).getByText('Avery Stone is offline')).toBeInTheDocument();
    act(() => {
      MockEventSource.last?.emit(presenceEnvelope('avery@acme.com', true));
    });
    expect(await within(dmsRegion).findByText('Avery Stone is online')).toBeInTheDocument();
  });

  it('seeds online dots from onlineSeed', () => {
    renderChats({ onlineSeed: ['avery@acme.com'] });
    const dmsRegion = screen.getByRole('region', { name: 'Direct messages' });
    expect(within(dmsRegion).getByText('Avery Stone is online')).toBeInTheDocument();
  });
});
