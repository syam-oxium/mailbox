'use client';

import { useMemo, useState } from 'react';
import { cn } from '@email-platform/ui';
import { FolderPlus, MessageSquare, Plus } from 'lucide-react';
import { SidebarSection, orderConversations, type OrderableRow } from './sidebar-section';
import { ConversationRow } from './conversation-row';
import { CreateChannelModal } from './create-channel-modal';
import { CreateSectionModal } from './create-section-modal';
import { SectionMenu } from './section-menu';
import { PeoplePicker } from './people-picker';
import type { ConversationVM, OrgUserVM, SidebarSectionVM } from '../view-models';

export interface WorkspaceSidebarProps {
  conversations: ConversationVM[];
  /** The signed-in user's custom sidebar sections (Slack "Create section"). Defaults to empty. */
  sections?: SidebarSectionVM[];
  activeId: string | null;
  orgUsers: OrgUserVM[];
  /** Live unread counts by conversation id (§3.4). Drives bold rows, count pills, and ordering. */
  unread?: Record<string, number>;
  /** Live mention counts by conversation id (subset of `unread`). Drives the accent mention pill. */
  mentions?: Record<string, number>;
  /** Whether a DM peer is currently online — drives the presence dot on DM rows (§3.3). */
  isOnline?: (email: string) => boolean;
  /** Whether the Threads view is the active center pane (highlights the Threads nav entry). */
  threadsActive?: boolean;
  /** Open the Threads view (§5 Phase 3). */
  onOpenThreads?: () => void;
  onSelect: (id: string) => void;
  onToggleStar: (conversation: ConversationVM) => void;
  /** Move a conversation into a custom section, or back to its default group with `null`. */
  onMoveToSection?: (conversationId: string, sectionId: string | null) => void;
  /** Toggle a custom section's collapsed flag (persisted per-user). */
  onToggleSectionCollapsed?: (section: SidebarSectionVM) => void;
  /** "Delete chat for me": hide the conversation from this user's sidebar (channels + DMs). */
  onHideConversation?: (conversationId: string) => void;
  /** Admin "Delete channel": hard-delete for everyone (only offered on rows where `canDelete`). */
  onDeleteChannel?: (conversationId: string) => Promise<{ ok: boolean; message?: string }>;
}

/**
 * The left workspace sidebar (§3.5): Slack-style sections in order — STARRED, CHANNELS (# public /
 * 🔒 private, with a '+' to create), DIRECT MESSAGES (with a people-picker '+'), then the user's
 * CUSTOM sections (Slack "Create section"), and a "Create section" affordance. Beige-white canvas,
 * our tokens. A conversation filed under a custom section is shown ONLY there — it is excluded from
 * the default Channels/DMs groups (matching Slack). Each row exposes a hover star + move-to-section
 * control; custom section headers collapse and carry a rename/delete menu.
 */
export function WorkspaceSidebar({
  conversations,
  sections = [],
  activeId,
  orgUsers,
  unread = {},
  mentions = {},
  isOnline,
  threadsActive = false,
  onOpenThreads,
  onSelect,
  onToggleStar,
  onMoveToSection,
  onToggleSectionCollapsed,
  onHideConversation,
  onDeleteChannel,
}: WorkspaceSidebarProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [createSectionOpen, setCreateSectionOpen] = useState(false);
  // Per-section channel creation (the "+" on a custom section header): the new channel is created AND
  // filed into this section in one step. Null = the targeted create modal is closed.
  const [createInSection, setCreateInSection] = useState<SidebarSectionVM | null>(null);

  // Custom sections sorted by order; the set of section ids that actually exist (to guard membership).
  const sortedSections = useMemo(
    () => [...sections].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [sections],
  );
  const sectionIds = useMemo(() => new Set(sortedSections.map((s) => s.id)), [sortedSections]);

  // A conversation belongs to a custom section only when its sectionId still points at a live section.
  const sectionOf = (c: ConversationVM): string | undefined =>
    c.sectionId && sectionIds.has(c.sectionId) ? c.sectionId : undefined;

  // "Deleted for me" rows stay OUT of the sidebar — unless they have unread activity (a new message
  // resurfaces them so nothing is missed) or are the currently-open conversation.
  const isVisible = (c: ConversationVM): boolean =>
    !c.hidden || (unread[c.id] ?? 0) > 0 || c.id === activeId;
  const visibleConversations = useMemo(
    () => conversations.filter(isVisible),
    [conversations, unread, activeId],
  );

  // Partition into Slack sections, then order each by unread → recency → muted-last (§3.4). Sectioned
  // (and unstarred) conversations are pulled OUT of the default Channels/DMs groups — Slack semantics.
  const { starred, channels, dms } = useMemo(() => {
    const toRows = (list: ConversationVM[]): OrderableRow[] =>
      list.map((conversation) => ({ conversation, unread: unread[conversation.id] ?? 0 }));
    const inDefaultGroup = (c: ConversationVM): boolean => !c.starred && !sectionOf(c);
    return {
      starred: orderConversations(toRows(visibleConversations.filter((c) => c.starred))),
      channels: orderConversations(
        toRows(visibleConversations.filter((c) => c.kind === 'channel' && inDefaultGroup(c))),
      ),
      dms: orderConversations(
        toRows(visibleConversations.filter((c) => c.kind === 'dm' && inDefaultGroup(c))),
      ),
    };
  }, [visibleConversations, unread, sectionIds]);

  // Rows filed under each custom section (channels + DMs mixed), ordered like every other group.
  const rowsBySection = useMemo(() => {
    const map = new Map<string, ConversationVM[]>();
    for (const section of sortedSections) {
      // Exclude starred rows so a starred+sectioned conversation shows ONLY under Starred (which
      // takes precedence, matching `inDefaultGroup` above) instead of double-rendering here too.
      const rows = visibleConversations.filter((c) => !c.starred && sectionOf(c) === section.id);
      map.set(
        section.id,
        orderConversations(rows.map((c) => ({ conversation: c, unread: unread[c.id] ?? 0 }))),
      );
    }
    return map;
  }, [visibleConversations, unread, sortedSections, sectionIds]);

  const renderRow = (c: ConversationVM) => (
    <li key={c.id}>
      <ConversationRow
        conversation={c}
        active={c.id === activeId}
        unread={unread[c.id] ?? 0}
        mentions={mentions[c.id] ?? 0}
        online={c.kind === 'dm' && c.peerEmail ? (isOnline?.(c.peerEmail) ?? false) : undefined}
        sections={sortedSections}
        onSelect={() => onSelect(c.id)}
        onToggleStar={() => onToggleStar(c)}
        onMoveToSection={
          onMoveToSection ? (sectionId) => onMoveToSection(c.id, sectionId) : undefined
        }
        onHide={onHideConversation ? () => onHideConversation(c.id) : undefined}
        onDelete={onDeleteChannel && c.canDelete ? () => onDeleteChannel(c.id) : undefined}
      />
    </li>
  );

  return (
    <nav
      aria-label="Conversations"
      className="min-h-0 overflow-auto border-b border-border bg-sidebar p-2 scrollbar-soft md:border-b-0 md:border-r"
    >
      {onOpenThreads && (
        <section aria-label="Views" className="mb-4">
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={onOpenThreads}
                aria-current={threadsActive ? 'true' : undefined}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  threadsActive ? 'bg-sidebar-accent font-semibold' : 'hover:bg-sidebar-accent/60',
                )}
              >
                <MessageSquare className="size-4 text-muted-foreground" aria-hidden="true" />
                Threads
              </button>
            </li>
          </ul>
        </section>
      )}

      <SidebarSection title="Starred" count={starred.length}>
        {starred.map(renderRow)}
      </SidebarSection>

      <SidebarSection
        title="Channels"
        count={channels.length}
        emptyLabel="No channels yet."
        action={
          <button
            type="button"
            aria-label="Create channel"
            onClick={() => setCreateOpen(true)}
            className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        }
      >
        {channels.map(renderRow)}
      </SidebarSection>

      <SidebarSection
        title="Direct messages"
        count={dms.length}
        emptyLabel="No direct messages yet."
        action={<PeoplePicker orgUsers={orgUsers} />}
      >
        {dms.map(renderRow)}
      </SidebarSection>

      {sortedSections.map((section) => {
        const rows = rowsBySection.get(section.id) ?? [];
        return (
          <SidebarSection
            key={section.id}
            title={section.name}
            count={rows.length}
            emptyLabel="No conversations here yet."
            collapsible
            collapsed={section.collapsed}
            onToggleCollapsed={() => onToggleSectionCollapsed?.(section)}
            action={
              <span className="flex items-center gap-0.5">
                <button
                  type="button"
                  aria-label={`Create channel in ${section.name}`}
                  title="Create channel in this section"
                  onClick={() => setCreateInSection(section)}
                  className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
                <SectionMenu section={section} />
              </span>
            }
          >
            {rows.map(renderRow)}
          </SidebarSection>
        );
      })}

      <button
        type="button"
        onClick={() => setCreateSectionOpen(true)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FolderPlus className="size-4" aria-hidden="true" />
        Create section
      </button>

      <CreateChannelModal open={createOpen} onOpenChange={setCreateOpen} />
      {/* Targeted create: keyed by section so re-opening for another section resets the 2-step form. */}
      <CreateChannelModal
        key={createInSection?.id ?? 'none'}
        open={createInSection !== null}
        onOpenChange={(next) => {
          if (!next) setCreateInSection(null);
        }}
        sectionId={createInSection?.id}
        sectionName={createInSection?.name}
      />
      <CreateSectionModal open={createSectionOpen} onOpenChange={setCreateSectionOpen} />
    </nav>
  );
}
