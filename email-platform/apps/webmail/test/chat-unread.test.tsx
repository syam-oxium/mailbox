import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import type { ConversationVM, MessageVM, OrgUserVM } from '@app/app/mail/chats/view-models';

// --- Mocks -------------------------------------------------------------------

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const markReadAction = vi.fn(async () => ({ ok: true }));
const setChannelNotificationPref = vi.fn(async () => ({ ok: true }));
const setChannelMuted = vi.fn(async () => ({ ok: true }));
vi.mock('@app/app/mail/chats/actions', () => ({
  sendChatMessage: vi.fn(async () => ({ ok: true })),
  setStarred: vi.fn(async () => ({ ok: true })),
  createChannel: vi.fn(async () => ({ ok: true, id: 'channel:new' })),
  startDm: vi.fn(async () => ({ ok: true, id: 'dm:a|b' })),
  addReaction: vi.fn(async () => ({ ok: true })),
  removeReaction: vi.fn(async () => ({ ok: true })),
  editMessage: vi.fn(async () => ({ ok: true })),
  deleteMessage: vi.fn(async () => ({ ok: true })),
  markReadAction: (...a: unknown[]) => markReadAction(...(a as [])),
  // Phase 3 ephemeral signals + thread reads (called on mount / on interaction):
  setTypingAction: vi.fn(async () => ({ ok: true })),
  heartbeatAction: vi.fn(async () => ({ ok: true })),
  listThreadAction: vi.fn(async () => ({ ok: true, replies: [] })),
  listUserThreadsAction: vi.fn(async () => ({ ok: true, threads: [] })),
  replyInThread: vi.fn(async () => ({ ok: true, id: 'reply:new' })),
  setChannelNotificationPref: (...a: unknown[]) => setChannelNotificationPref(...(a as [])),
  setChannelMuted: (...a: unknown[]) => setChannelMuted(...(a as [])),
  setChannelTopic: vi.fn(async () => ({ ok: true })),
  setChannelDescription: vi.fn(async () => ({ ok: true })),
  setChannelVisibility: vi.fn(async () => ({ ok: true })),
  renameChannel: vi.fn(async () => ({ ok: true })),
  archiveChannel: vi.fn(async () => ({ ok: true })),
  leaveChannel: vi.fn(async () => ({ ok: true })),
  joinChannel: vi.fn(async () => ({ ok: true })),
  addMembers: vi.fn(async () => ({ ok: true })),
}));

// Stub the sibling-owned thread components so the shell renders without the real thread panel.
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
    <input
      aria-label={placeholder}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSend((e.target as HTMLInputElement).value);
      }}
    />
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

// Stub Notification so we can observe permission requests + firing without a real browser API.
interface NotifyCall {
  title: string;
  options?: { body?: string; tag?: string };
}
class MockNotification {
  static permission: 'default' | 'granted' | 'denied' = 'granted';
  static requestPermission = vi.fn(async () => MockNotification.permission);
  static fired: NotifyCall[] = [];
  onclick: (() => void) | null = null;
  constructor(
    public title: string,
    public options?: { body?: string; tag?: string },
  ) {
    MockNotification.fired.push({ title, options });
  }
  close(): void {}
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

function dm(id: string, title: string, extra: Partial<ConversationVM> = {}): ConversationVM {
  return {
    id,
    kind: 'dm',
    title,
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
    ...extra,
  };
}

const orgUsers: OrgUserVM[] = [{ email: 'avery@acme.com', name: 'Avery Stone' }];

function messageEnvelope(over: {
  id: string;
  conversationId: string;
  senderEmail: string;
  body: string;
  mentions?: string[];
}): string {
  return JSON.stringify({
    v: 1,
    type: 'message.created',
    id: `evt:${over.id}`,
    ts: '2026-07-03T09:20:00.000Z',
    conversationId: over.conversationId,
    payload: {
      message: {
        id: over.id,
        conversationId: over.conversationId,
        senderEmail: over.senderEmail,
        body: over.body,
        createdAt: '2026-07-03T09:20:00.000Z',
        mentions: over.mentions ?? [],
      },
    },
  });
}

function renderChats(overrides: Partial<Parameters<typeof ChatsView>[0]> = {}) {
  return render(
    <TooltipProvider>
      <ChatsView
        me={me}
        conversations={[channel('channel:general', 'general'), channel('channel:team', 'team')]}
        activeId="channel:general"
        messages={[]}
        orgUsers={orgUsers}
        {...overrides}
      />
    </TooltipProvider>,
  );
}

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  markReadAction.mockClear();
  setChannelNotificationPref.mockClear();
  setChannelMuted.mockClear();
  MockEventSource.last = null;
  MockNotification.fired = [];
  MockNotification.permission = 'granted';
  MockNotification.requestPermission.mockClear();
  vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// --- Unread badges -----------------------------------------------------------

describe('sidebar unread / mention badges', () => {
  it('shows an unread count pill for a NON-active conversation on an inbound message', async () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm2',
          conversationId: 'channel:team',
          senderEmail: 'avery@acme.com',
          body: 'ping',
        }),
      );
    });
    expect(await screen.findByLabelText('1 unread')).toBeInTheDocument();
  });

  it('does NOT raise a badge for the ACTIVE conversation (auto-read)', () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm3',
          conversationId: 'channel:general', // active
          senderEmail: 'avery@acme.com',
          body: 'in the room',
        }),
      );
    });
    expect(screen.queryByLabelText(/unread/)).toBeNull();
  });

  it('advances the read cursor for an inbound message in the ACTIVE conversation', async () => {
    renderChats();
    expect(markReadAction).not.toHaveBeenCalled();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm3b',
          conversationId: 'channel:general', // active — being read right now
          senderEmail: 'avery@acme.com',
          body: 'read live',
        }),
      );
    });
    await waitFor(() => expect(markReadAction).toHaveBeenCalledWith('channel:general'));
    expect(markReadAction).toHaveBeenCalledTimes(1);
  });

  // Regression: markReadAction revalidates the route, so calling it on an idle load re-renders the
  // page, which used to re-run the mark-read effect (its `markRead` prop was a fresh closure every
  // render) — an infinite action/refresh loop ("Maximum update depth exceeded" on /mail/chats).
  it('does NOT call markReadAction on an idle load, even across prop-identity refreshes', async () => {
    const { rerender } = renderChats();
    // Simulate the RSC refreshes an idle page receives: same values, all-new object identities.
    for (let i = 0; i < 2; i += 1) {
      rerender(
        <TooltipProvider>
          <ChatsView
            me={{ ...me }}
            conversations={[channel('channel:general', 'general'), channel('channel:team', 'team')]}
            activeId="channel:general"
            messages={[]}
            orgUsers={orgUsers.map((u) => ({ ...u }))}
          />
        </TooltipProvider>,
      );
    }
    await act(async () => {});
    expect(markReadAction).not.toHaveBeenCalled();
  });

  it('clears the badge and calls markReadAction when the conversation becomes active', async () => {
    const { rerender } = renderChats();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm4',
          conversationId: 'channel:team',
          senderEmail: 'avery@acme.com',
          body: 'over here',
        }),
      );
    });
    expect(await screen.findByLabelText('1 unread')).toBeInTheDocument();

    // Navigate to the previously-unread conversation.
    rerender(
      <TooltipProvider>
        <ChatsView
          me={me}
          conversations={[channel('channel:general', 'general'), channel('channel:team', 'team')]}
          activeId="channel:team"
          messages={[]}
          orgUsers={orgUsers}
        />
      </TooltipProvider>,
    );

    await waitFor(() => expect(markReadAction).toHaveBeenCalledWith('channel:team'));
    expect(screen.queryByLabelText('1 unread')).toBeNull();
  });

  it('increments the mention pill when an inbound message @-mentions me', async () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm5',
          conversationId: 'channel:team',
          senderEmail: 'avery@acme.com',
          body: 'hey @sam',
          mentions: ['sam@acme.com'],
        }),
      );
    });
    expect(await screen.findByLabelText('1 mention')).toBeInTheDocument();
  });

  it('treats @channel / @here as a mention', async () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm6',
          conversationId: 'channel:team',
          senderEmail: 'avery@acme.com',
          body: 'listen up @channel',
          mentions: ['channel'],
        }),
      );
    });
    expect(await screen.findByLabelText('1 mention')).toBeInTheDocument();
  });

  it('a MUTED conversation suppresses the unread count pill', () => {
    renderChats({
      conversations: [
        channel('channel:general', 'general'),
        channel('channel:team', 'team', { muted: true }),
      ],
    });
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm7',
          conversationId: 'channel:team',
          senderEmail: 'avery@acme.com',
          body: 'quiet',
        }),
      );
    });
    expect(screen.queryByLabelText(/unread/)).toBeNull();
  });

  it('does not badge my own inbound message', () => {
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm8',
          conversationId: 'channel:team',
          senderEmail: 'sam@acme.com', // me
          body: 'echo',
        }),
      );
    });
    expect(screen.queryByLabelText(/unread/)).toBeNull();
  });
});

// --- Notification menu -------------------------------------------------------

describe('notification preference menu', () => {
  it('calls setChannelNotificationPref when a pref is chosen', async () => {
    renderChats();
    fireEvent.click(screen.getByRole('button', { name: 'Notification preferences' }));
    const menu = await screen.findByRole('menu', { name: 'Notification preferences' });
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: /Mentions only/ }));
    await waitFor(() =>
      expect(setChannelNotificationPref).toHaveBeenCalledWith('channel:general', 'mentions'),
    );
  });

  it('calls setChannelMuted from the Mute toggle', async () => {
    renderChats();
    fireEvent.click(screen.getByRole('button', { name: 'Notification preferences' }));
    const toggle = await screen.findByRole('switch', { name: 'Mute conversation' });
    fireEvent.click(toggle);
    await waitFor(() => expect(setChannelMuted).toHaveBeenCalledWith('channel:general', true));
  });
});

// --- Web Notifications permission gating -------------------------------------

describe('Web Notifications permission', () => {
  it('does NOT request Notification permission on load', () => {
    MockNotification.permission = 'default';
    vi.stubGlobal('Notification', MockNotification as unknown as typeof Notification);
    renderChats();
    expect(MockNotification.requestPermission).not.toHaveBeenCalled();
  });

  it('requests permission only on the explicit Enable toggle gesture', async () => {
    MockNotification.permission = 'default';
    vi.stubGlobal('Notification', MockNotification as unknown as typeof Notification);
    renderChats();
    expect(MockNotification.requestPermission).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Notification preferences' }));
    const enable = await screen.findByRole('switch', { name: 'Enable desktop notifications' });
    fireEvent.click(enable);
    await waitFor(() => expect(MockNotification.requestPermission).toHaveBeenCalledTimes(1));
  });

  it('fires a desktop notification for a hidden tab on a mentioning inbound message', () => {
    vi.stubGlobal('Notification', MockNotification as unknown as typeof Notification);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm9',
          conversationId: 'channel:team',
          senderEmail: 'avery@acme.com',
          body: 'ping @sam',
          mentions: ['sam@acme.com'],
        }),
      );
    });
    expect(MockNotification.fired).toHaveLength(1);
    expect(MockNotification.fired[0]?.options?.tag).toBe('channel:team');
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  });

  it('does NOT fire a desktop notification when the tab is visible', () => {
    vi.stubGlobal('Notification', MockNotification as unknown as typeof Notification);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    renderChats();
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm10',
          conversationId: 'channel:team',
          senderEmail: 'avery@acme.com',
          body: 'ping @sam',
          mentions: ['sam@acme.com'],
        }),
      );
    });
    expect(MockNotification.fired).toHaveLength(0);
  });

  it('does NOT fire a desktop notification for a muted conversation even when hidden', () => {
    vi.stubGlobal('Notification', MockNotification as unknown as typeof Notification);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    renderChats({
      conversations: [
        channel('channel:general', 'general'),
        dm('dm:sam|avery', 'Avery Stone', { muted: true }),
      ],
    });
    act(() => {
      MockEventSource.last?.emit(
        messageEnvelope({
          id: 'm11',
          conversationId: 'dm:sam|avery',
          senderEmail: 'avery@acme.com',
          body: 'psst',
        }),
      );
    });
    expect(MockNotification.fired).toHaveLength(0);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  });
});
