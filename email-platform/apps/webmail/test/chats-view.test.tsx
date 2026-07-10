import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import type { ConversationVM, MessageVM, OrgUserVM } from '@app/app/mail/chats/view-models';
import { expectNoA11yViolations } from './axe';

// --- Mocks -------------------------------------------------------------------

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const sendChatMessage = vi.fn(async () => ({ ok: true }));
const setStarred = vi.fn(async () => ({ ok: true }));
const createChannel = vi.fn(async () => ({ ok: true, id: 'channel:new' }));
const startDm = vi.fn(async () => ({ ok: true, id: 'dm:a|b' }));
const addReaction = vi.fn(async () => ({ ok: true }));
const removeReaction = vi.fn(async () => ({ ok: true }));
const editMessage = vi.fn(async () => ({ ok: true }));
const deleteMessage = vi.fn(async () => ({ ok: true }));
const markReadAction = vi.fn(async () => ({ ok: true }));
vi.mock('@app/app/mail/chats/actions', () => ({
  sendChatMessage: (...a: unknown[]) => sendChatMessage(...(a as [])),
  setStarred: (...a: unknown[]) => setStarred(...(a as [])),
  createChannel: (...a: unknown[]) => createChannel(...(a as [])),
  startDm: (...a: unknown[]) => startDm(...(a as [])),
  addReaction: (...a: unknown[]) => addReaction(...(a as [])),
  removeReaction: (...a: unknown[]) => removeReaction(...(a as [])),
  editMessage: (...a: unknown[]) => editMessage(...(a as [])),
  deleteMessage: (...a: unknown[]) => deleteMessage(...(a as [])),
  markReadAction: (...a: unknown[]) => markReadAction(...(a as [])),
  // Phase 3 ephemeral signals + thread reads (called on mount / on interaction):
  setTypingAction: vi.fn(async () => ({ ok: true })),
  heartbeatAction: vi.fn(async () => ({ ok: true })),
  listThreadAction: vi.fn(async () => ({ ok: true, replies: [] })),
  listUserThreadsAction: vi.fn(async () => ({ ok: true, threads: [] })),
  replyInThread: vi.fn(async () => ({ ok: true, id: 'reply:new' })),
  // header/settings actions referenced by child components:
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

// Huddle server actions are `'use server'` (server-only deps) — stub them so the client shell imports
// cleanly under jsdom. The dock/media engine is exercised by its own test (chats-huddle.test.tsx).
const mintHuddleTicket = vi.fn(async () => ({ ok: true, ticket: null }));
vi.mock('@app/app/mail/chats/huddle/actions', () => ({
  mintHuddleTicket: (...a: unknown[]) => mintHuddleTicket(...(a as [])),
  getActiveHuddle: vi.fn(async () => ({ ok: true, huddle: null })),
}));

// Stub the sibling-owned thread components with a minimal harness that exercises the shell callbacks.
vi.mock('@app/app/mail/chats/thread/message-list', () => ({
  MessageList: ({ messages }: { messages: MessageVM[] }) => (
    <ul aria-label="Messages">
      {messages.map((m) => (
        <li key={m.id}>{m.body}</li>
      ))}
    </ul>
  ),
}));
vi.mock('@app/app/mail/chats/thread/composer', () => ({
  Composer: ({ placeholder, onSend }: { placeholder: string; onSend: (b: string) => void }) => (
    <div>
      <input
        aria-label={placeholder}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSend((e.target as HTMLInputElement).value);
        }}
      />
    </div>
  ),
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

const conversations: ConversationVM[] = [
  channel('channel:general', 'general'),
  channel('channel:team', 'team'),
  {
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
  },
];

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

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  sendChatMessage.mockClear();
  setStarred.mockClear();
  MockEventSource.last = null;
  vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ChatsView shell', () => {
  it('renders the sidebar with Channels and Direct messages sections', () => {
    renderChats();
    expect(screen.getByRole('navigation', { name: 'Conversations' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Channels' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Direct messages' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'general' })).toBeInTheDocument();
    // The DM row's accessible name includes its avatar initials; match the visible label instead.
    const dms = screen.getByRole('region', { name: 'Direct messages' });
    expect(within(dms).getByText('Avery Stone')).toBeInTheDocument();
  });

  it('switching conversation pushes the ?c= route', () => {
    renderChats();
    fireEvent.click(screen.getByRole('button', { name: /^team/ }));
    expect(push).toHaveBeenCalledWith('/mail/chats?c=channel%3Ateam');
  });

  it('the composer calls sendChatMessage and optimistically shows the message', async () => {
    renderChats();
    const composer = screen.getByLabelText('Message #general');
    fireEvent.keyDown(composer, { key: 'Enter', target: { value: 'Hello team' } });
    await waitFor(() =>
      // A plain message sends no format opts (the trailing arg is undefined).
      expect(sendChatMessage).toHaveBeenCalledWith('channel:general', 'Hello team', undefined),
    );
    expect(screen.getByText('Hello team')).toBeInTheDocument();
  });

  it('subscribes to the SSE stream and appends a message.created envelope', async () => {
    renderChats();
    expect(MockEventSource.last?.url).toBe('/api/chats/stream');
    act(() => {
      MockEventSource.last?.emit(
        JSON.stringify({
          v: 1,
          type: 'message.created',
          id: 'e1',
          ts: '2026-07-03T09:20:00.000Z',
          conversationId: 'channel:general',
          payload: {
            message: {
              id: 'm2',
              conversationId: 'channel:general',
              senderEmail: 'avery@acme.com',
              body: 'Live message',
              createdAt: '2026-07-03T09:20:00.000Z',
            },
          },
        }),
      );
    });
    expect(await screen.findByText('Live message')).toBeInTheDocument();
  });

  it('dedupes a message.created envelope repeating an existing id', () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        JSON.stringify({
          v: 1,
          type: 'message.created',
          id: 'e2',
          ts: '2026-07-03T09:14:00.000Z',
          conversationId: 'channel:general',
          payload: {
            message: {
              id: 'm1',
              conversationId: 'channel:general',
              senderEmail: 'avery@acme.com',
              body: 'Morning!',
              createdAt: '2026-07-03T09:14:00.000Z',
            },
          },
        }),
      );
    });
    expect(screen.getAllByText('Morning!')).toHaveLength(1);
  });

  it('conversation.updated triggers a router.refresh', () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        JSON.stringify({
          v: 1,
          type: 'conversation.updated',
          id: 'e3',
          ts: '2026-07-03T09:30:00.000Z',
          conversationId: 'channel:general',
          payload: { conversation: { id: 'channel:general' } },
        }),
      );
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('closes the EventSource on unmount', () => {
    const { unmount } = renderChats();
    const source = MockEventSource.last;
    unmount();
    expect(source?.closed).toBe(true);
  });

  it('star toggle calls setStarred with the negated state', async () => {
    renderChats();
    fireEvent.click(screen.getByRole('button', { name: 'Star general' }));
    await waitFor(() => expect(setStarred).toHaveBeenCalledWith('channel:general', true));
  });

  it('shows an empty pane when there is no active conversation', () => {
    renderChats({ conversations: [], activeId: null, messages: [] });
    expect(screen.getByText(/No conversations yet/)).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = renderChats();
    await expectNoA11yViolations(container);
  });
});
