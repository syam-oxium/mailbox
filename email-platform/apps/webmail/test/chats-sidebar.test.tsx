import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import type { ConversationVM, OrgUserVM, SidebarSectionVM } from '@app/app/mail/chats/view-models';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const createChannel = vi.fn(async () => ({ ok: true, id: 'channel:new' }));
const startDm = vi.fn(async () => ({ ok: true, id: 'dm:a|b' }));
const createSectionAction = vi.fn(async () => ({ ok: true }));
const renameSectionAction = vi.fn(async () => ({ ok: true }));
const deleteSectionAction = vi.fn(async () => ({ ok: true }));
vi.mock('@app/app/mail/chats/actions', () => ({
  createChannel: (...a: unknown[]) => createChannel(...(a as [])),
  startDm: (...a: unknown[]) => startDm(...(a as [])),
  createSectionAction: (...a: unknown[]) => createSectionAction(...(a as [])),
  renameSectionAction: (...a: unknown[]) => renameSectionAction(...(a as [])),
  deleteSectionAction: (...a: unknown[]) => deleteSectionAction(...(a as [])),
}));

import { WorkspaceSidebar } from '@app/app/mail/chats/sidebar/workspace-sidebar';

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
  channel('channel:general', 'general', { starred: true }),
  channel('channel:team', 'team'),
  channel('channel:secret', 'secret', { visibility: 'private' }),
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

const orgUsers: OrgUserVM[] = [{ email: 'avery@acme.com', name: 'Avery Stone' }];

const onSelect = vi.fn();
const onToggleStar = vi.fn();
const onMoveToSection = vi.fn();
const onToggleSectionCollapsed = vi.fn();

interface RenderOverrides {
  sections?: SidebarSectionVM[];
}

function renderSidebar(overrides: RenderOverrides = {}) {
  return render(
    <TooltipProvider>
      <WorkspaceSidebar
        conversations={conversations}
        sections={overrides.sections ?? []}
        activeId="channel:general"
        orgUsers={orgUsers}
        onSelect={onSelect}
        onToggleStar={onToggleStar}
        onMoveToSection={onMoveToSection}
        onToggleSectionCollapsed={onToggleSectionCollapsed}
      />
    </TooltipProvider>,
  );
}

beforeEach(() => {
  push.mockClear();
  createChannel.mockClear();
  startDm.mockClear();
  createSectionAction.mockClear();
  renameSectionAction.mockClear();
  deleteSectionAction.mockClear();
  onSelect.mockClear();
  onToggleStar.mockClear();
  onMoveToSection.mockClear();
  onToggleSectionCollapsed.mockClear();
});

describe('WorkspaceSidebar', () => {
  it('renders Starred, Channels and Direct messages sections', () => {
    renderSidebar();
    expect(screen.getByRole('region', { name: 'Starred' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Channels' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Direct messages' })).toBeInTheDocument();
  });

  it('lists a starred channel under Starred and unstarred ones under Channels', () => {
    renderSidebar();
    const starred = screen.getByRole('region', { name: 'Starred' });
    expect(within(starred).getByRole('button', { name: 'general' })).toBeInTheDocument();
    const channels = screen.getByRole('region', { name: 'Channels' });
    expect(within(channels).getByRole('button', { name: 'team' })).toBeInTheDocument();
    expect(within(channels).queryByRole('button', { name: 'general' })).toBeNull();
  });

  it('star toggle on a row invokes onToggleStar with the conversation', () => {
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'Star team' }));
    expect(onToggleStar).toHaveBeenCalledWith(expect.objectContaining({ id: 'channel:team' }));
  });

  it('selecting a row invokes onSelect with the id', () => {
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: /^team/ }));
    expect(onSelect).toHaveBeenCalledWith('channel:team');
  });

  it('create-channel is a 2-step flow ending in createChannel + route', async () => {
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'Create channel' }));

    // Step 1: name.
    const name = await screen.findByLabelText('Name');
    fireEvent.change(name, { target: { value: 'design' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    // Step 2: visibility → select Private → Create.
    const privateOption = await screen.findByRole('button', { name: /private/i });
    fireEvent.click(privateOption);
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() =>
      expect(createChannel).toHaveBeenCalledWith('design', { visibility: 'private' }),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith('/mail/chats?c=channel%3Anew'));
  });

  it('the people-picker starts a DM', async () => {
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'New message' }));
    const people = await screen.findByRole('list', { name: 'People' });
    fireEvent.click(within(people).getByRole('button', { name: /Avery Stone/ }));
    await waitFor(() => expect(startDm).toHaveBeenCalledWith('avery@acme.com'));
  });
});

describe('WorkspaceSidebar / custom sections', () => {
  const sections: SidebarSectionVM[] = [
    { id: 'sec:proj', name: 'Projects', collapsed: false, order: 0 },
  ];
  // The 'team' channel is filed under the custom section.
  const sectioned: ConversationVM[] = [
    channel('channel:general', 'general', { starred: true }),
    channel('channel:team', 'team', { sectionId: 'sec:proj' }),
    channel('channel:secret', 'secret', { visibility: 'private' }),
  ];

  function renderWithSection(collapsed = false) {
    return render(
      <TooltipProvider>
        <WorkspaceSidebar
          conversations={sectioned}
          sections={[{ ...sections[0]!, collapsed }]}
          activeId="channel:general"
          orgUsers={orgUsers}
          onSelect={onSelect}
          onToggleStar={onToggleStar}
          onMoveToSection={onMoveToSection}
          onToggleSectionCollapsed={onToggleSectionCollapsed}
        />
      </TooltipProvider>,
    );
  }

  it('renders a custom section with its rows and excludes them from Channels', () => {
    renderWithSection();
    const projects = screen.getByRole('region', { name: 'Projects' });
    expect(within(projects).getByRole('button', { name: /^team/ })).toBeInTheDocument();
    // The sectioned channel is NOT duplicated under the default Channels group.
    const channels = screen.getByRole('region', { name: 'Channels' });
    expect(within(channels).queryByRole('button', { name: /^team/ })).toBeNull();
  });

  it('a starred + sectioned conversation renders only under Starred (Starred wins)', () => {
    const both: ConversationVM[] = [
      channel('channel:pinned', 'pinned', { starred: true, sectionId: 'sec:proj' }),
    ];
    render(
      <TooltipProvider>
        <WorkspaceSidebar
          conversations={both}
          sections={sections}
          activeId="channel:pinned"
          orgUsers={orgUsers}
          onSelect={onSelect}
          onToggleStar={onToggleStar}
          onMoveToSection={onMoveToSection}
          onToggleSectionCollapsed={onToggleSectionCollapsed}
        />
      </TooltipProvider>,
    );
    // Present under Starred...
    const starred = screen.getByRole('region', { name: 'Starred' });
    expect(within(starred).getByRole('button', { name: /^pinned/ })).toBeInTheDocument();
    // ...and NOT double-rendered under its custom section.
    const projects = screen.getByRole('region', { name: 'Projects' });
    expect(within(projects).queryByRole('button', { name: /^pinned/ })).toBeNull();
  });

  it('collapsing a section hides its rows and toggling calls onToggleSectionCollapsed', () => {
    const { rerender } = renderWithSection(false);
    // Expanded: the row is visible.
    expect(
      within(screen.getByRole('region', { name: 'Projects' })).getByRole('button', {
        name: /^team/,
      }),
    ).toBeInTheDocument();

    // Toggle the collapsible heading.
    fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
    expect(onToggleSectionCollapsed).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sec:proj' }),
    );

    // Re-render as collapsed: the row is hidden.
    rerender(
      <TooltipProvider>
        <WorkspaceSidebar
          conversations={sectioned}
          sections={[{ ...sections[0]!, collapsed: true }]}
          activeId="channel:general"
          orgUsers={orgUsers}
          onSelect={onSelect}
          onToggleStar={onToggleStar}
          onMoveToSection={onMoveToSection}
          onToggleSectionCollapsed={onToggleSectionCollapsed}
        />
      </TooltipProvider>,
    );
    expect(
      within(screen.getByRole('region', { name: 'Projects' })).queryByRole('button', {
        name: /^team/,
      }),
    ).toBeNull();
  });

  it('the Create section affordance opens the modal and creates a section', async () => {
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'Create section' }));
    const name = await screen.findByLabelText('Name');
    fireEvent.change(name, { target: { value: 'Team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(createSectionAction).toHaveBeenCalledWith('Team'));
  });

  it('a row offers Move to section with the user sections', async () => {
    renderWithSection();
    // The 'general' row's move control lists the section.
    const generalRow = screen
      .getByRole('button', { name: /^general/ })
      .closest('div') as HTMLElement;
    fireEvent.click(within(generalRow).getByRole('button', { name: /Move general to a section/ }));
    const menu = await screen.findByRole('list', { name: 'Move to section' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Projects' }));
    expect(onMoveToSection).toHaveBeenCalledWith('channel:general', 'sec:proj');
  });

  it('hides a "deleted for me" row unless it has unread or is active', () => {
    const convs: ConversationVM[] = [
      channel('channel:keep', 'keep'),
      channel('channel:gone', 'gone', { hidden: true }),
      channel('channel:loud', 'loud', { hidden: true, unread: 3 }),
    ];
    render(
      <TooltipProvider>
        <WorkspaceSidebar
          conversations={convs}
          activeId={null}
          orgUsers={orgUsers}
          unread={{ 'channel:loud': 3 }}
          onSelect={onSelect}
          onToggleStar={onToggleStar}
        />
      </TooltipProvider>,
    );
    const channels = screen.getByRole('region', { name: 'Channels' });
    expect(within(channels).getByRole('button', { name: 'keep' })).toBeInTheDocument();
    // Hidden + read + not active → filtered out.
    expect(within(channels).queryByRole('button', { name: 'gone' })).toBeNull();
    // Hidden but unread → resurfaced so nothing is missed.
    expect(within(channels).getByRole('button', { name: /^loud/ })).toBeInTheDocument();
  });

  it('a hidden row is still shown when it is the active conversation', () => {
    const convs: ConversationVM[] = [channel('channel:open', 'open', { hidden: true })];
    render(
      <TooltipProvider>
        <WorkspaceSidebar
          conversations={convs}
          activeId="channel:open"
          orgUsers={orgUsers}
          onSelect={onSelect}
          onToggleStar={onToggleStar}
        />
      </TooltipProvider>,
    );
    expect(screen.getByRole('button', { name: 'open' })).toBeInTheDocument();
  });

  it('the row ... menu offers "Delete chat for me" and calls onHideConversation', async () => {
    const onHide = vi.fn();
    render(
      <TooltipProvider>
        <WorkspaceSidebar
          conversations={[channel('channel:x', 'x')]}
          activeId={null}
          orgUsers={orgUsers}
          onSelect={onSelect}
          onToggleStar={onToggleStar}
          onHideConversation={onHide}
        />
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More options for x' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete chat for me' }));
    expect(onHide).toHaveBeenCalledWith('channel:x');
  });

  it('hides admin "Delete channel" from a non-creator row', () => {
    render(
      <TooltipProvider>
        <WorkspaceSidebar
          conversations={[channel('channel:theirs', 'theirs', { canDelete: false })]}
          activeId={null}
          orgUsers={orgUsers}
          onSelect={onSelect}
          onToggleStar={onToggleStar}
          onHideConversation={vi.fn()}
          onDeleteChannel={vi.fn(async () => ({ ok: true }))}
        />
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More options for theirs' }));
    // Only "Delete chat for me" is offered — no channel-wide delete for a non-admin.
    expect(screen.getByRole('button', { name: 'Delete chat for me' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete channel' })).toBeNull();
  });

  it('creator row: Delete channel → confirm → calls onDeleteChannel', async () => {
    const onDelete = vi.fn(async () => ({ ok: true }));
    render(
      <TooltipProvider>
        <WorkspaceSidebar
          conversations={[channel('channel:mine', 'mine', { canDelete: true })]}
          activeId={null}
          orgUsers={orgUsers}
          onSelect={onSelect}
          onToggleStar={onToggleStar}
          onHideConversation={vi.fn()}
          onDeleteChannel={onDelete}
        />
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More options for mine' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete channel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete for everyone' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('channel:mine'));
  });
});
