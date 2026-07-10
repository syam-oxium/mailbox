import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import type { ConversationVM, OrgUserVM } from '@app/app/mail/chats/view-models';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const renameChannel = vi.fn(async () => ({ ok: true }));
const setChannelTopic = vi.fn(async () => ({ ok: true }));
const setChannelDescription = vi.fn(async () => ({ ok: true }));
const setChannelVisibility = vi.fn(async () => ({ ok: true }));
const archiveChannel = vi.fn(async () => ({ ok: true }));
const leaveChannel = vi.fn(async () => ({ ok: true }));
const joinChannel = vi.fn(async () => ({ ok: true }));
const addMembers = vi.fn(async () => ({ ok: true }));
vi.mock('@app/app/mail/chats/actions', () => ({
  renameChannel: (...a: unknown[]) => renameChannel(...(a as [])),
  setChannelTopic: (...a: unknown[]) => setChannelTopic(...(a as [])),
  setChannelDescription: (...a: unknown[]) => setChannelDescription(...(a as [])),
  setChannelVisibility: (...a: unknown[]) => setChannelVisibility(...(a as [])),
  archiveChannel: (...a: unknown[]) => archiveChannel(...(a as [])),
  leaveChannel: (...a: unknown[]) => leaveChannel(...(a as [])),
  joinChannel: (...a: unknown[]) => joinChannel(...(a as [])),
  addMembers: (...a: unknown[]) => addMembers(...(a as [])),
}));

import { ChannelHeader } from '@app/app/mail/chats/header/channel-header';

const orgUsers: OrgUserVM[] = [
  { email: 'avery@acme.com', name: 'Avery Stone' },
  { email: 'jordan@acme.com', name: 'Jordan Lee' },
];

function channel(extra: Partial<ConversationVM> = {}): ConversationVM {
  return {
    id: 'channel:general',
    kind: 'channel',
    title: 'general',
    visibility: 'public',
    topic: 'Daily standup',
    description: '',
    peerEmail: '',
    memberEmails: ['sam@acme.com'],
    memberCount: 1,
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

function renderHeader(conversation: ConversationVM) {
  return render(
    <TooltipProvider>
      <ChannelHeader conversation={conversation} orgUsers={orgUsers} />
    </TooltipProvider>,
  );
}

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  renameChannel.mockClear();
  setChannelVisibility.mockClear();
  archiveChannel.mockClear();
  leaveChannel.mockClear();
  joinChannel.mockClear();
  addMembers.mockClear();
});

describe('ChannelHeader', () => {
  it('shows the channel name, member count and an enabled Huddle button that starts a huddle', () => {
    const onStartHuddle = vi.fn();
    render(
      <TooltipProvider>
        <ChannelHeader conversation={channel()} orgUsers={orgUsers} onStartHuddle={onStartHuddle} />
      </TooltipProvider>,
    );
    expect(screen.getByText('#general')).toBeInTheDocument();
    expect(screen.getByLabelText('1 members')).toBeInTheDocument();
    const huddle = screen.getByRole('button', { name: /^Huddle$/ });
    expect(huddle).toBeEnabled();
    fireEvent.click(huddle);
    expect(onStartHuddle).toHaveBeenCalledTimes(1);
  });

  it('renders a green "Join huddle · N" button when a huddle is already active', () => {
    const onStartHuddle = vi.fn();
    render(
      <TooltipProvider>
        <ChannelHeader
          conversation={channel()}
          orgUsers={orgUsers}
          huddleActive
          huddleParticipantCount={3}
          onStartHuddle={onStartHuddle}
        />
      </TooltipProvider>,
    );
    const join = screen.getByRole('button', { name: /Join huddle · 3/ });
    expect(join).toBeEnabled();
    fireEvent.click(join);
    expect(onStartHuddle).toHaveBeenCalledTimes(1);
    // The idle "Huddle" start button is replaced by the active-join button.
    expect(screen.queryByRole('button', { name: /^Huddle$/ })).toBeNull();
  });

  it('opens channel settings and renames via renameChannel', async () => {
    renderHeader(channel());
    fireEvent.click(screen.getByRole('button', { name: 'Channel settings' }));
    const dialog = await screen.findByRole('dialog');
    const nameInput = within(dialog).getByLabelText('Name');
    fireEvent.change(nameInput, { target: { value: 'ops' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(renameChannel).toHaveBeenCalledWith('channel:general', 'ops'));
  });

  it('opens add-coworkers and adds a selected user via addMembers', async () => {
    renderHeader(channel());
    fireEvent.click(screen.getByRole('button', { name: 'Add coworkers' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByLabelText('Add Avery Stone'));
    fireEvent.click(within(dialog).getByRole('button', { name: /^Add/ }));
    await waitFor(() =>
      expect(addMembers).toHaveBeenCalledWith('channel:general', ['avery@acme.com']),
    );
  });

  it('shows a Join button on a public channel the user is not a member of', async () => {
    renderHeader(channel({ isMember: false, memberEmails: [] }));
    const join = screen.getByRole('button', { name: 'Join' });
    fireEvent.click(join);
    await waitFor(() => expect(joinChannel).toHaveBeenCalledWith('channel:general'));
  });

  it('hides the Join button when the user is already a member', () => {
    renderHeader(channel({ isMember: true }));
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
  });
});
