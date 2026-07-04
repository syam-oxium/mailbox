'use client';

import {
  Avatar,
  AvatarFallback,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from '@email-platform/ui';
import { Check, FolderInput, Hash, Lock, Star } from 'lucide-react';
import { avatarClass } from '@app/lib/ui-helpers';
import { PresenceDot } from '../presence-dot';
import type { ConversationVM, SidebarSectionVM } from '../view-models';

/** 1–2 letter initials for an avatar fallback from a name or email. */
function initialsOf(seed: string): string {
  const parts = seed.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : seed.slice(0, 2);
  return letters.toUpperCase();
}

/**
 * The leading glyph for a conversation row: private channels get a lock, public a hash, DMs an avatar
 * with a presence dot overlaid when we know the peer's online state (`online` undefined = unknown,
 * e.g. a channel row, so no dot renders).
 */
function RowLeading({ conversation, online }: { conversation: ConversationVM; online?: boolean }) {
  if (conversation.kind === 'channel') {
    const Icon = conversation.visibility === 'private' ? Lock : Hash;
    return (
      <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="relative shrink-0">
      <Avatar className="size-6">
        <AvatarFallback
          className={cn(
            'text-[10px] font-semibold',
            avatarClass(conversation.peerEmail || conversation.title),
          )}
        >
          {initialsOf(conversation.title)}
        </AvatarFallback>
      </Avatar>
      {online !== undefined && (
        <PresenceDot
          online={online}
          label={conversation.title}
          className="absolute -bottom-0.5 -right-0.5 ring-sidebar"
        />
      )}
    </span>
  );
}

export interface ConversationRowProps {
  conversation: ConversationVM;
  active: boolean;
  /** Live unread count for this row (0 = fully read). Drives bold text + the count pill. */
  unread?: number;
  /** Live mention count (subset of `unread`). Drives the accent `@ N` pill / subtle dot when muted. */
  mentions?: number;
  /** DM peer online state (§3.3): true/false renders a presence dot; undefined = no dot (channels). */
  online?: boolean;
  /** The user's custom sections offered in the "Move to section" menu (Slack "Create section"). */
  sections?: SidebarSectionVM[];
  onSelect: () => void;
  onToggleStar: () => void;
  /** Move this row into a custom section, or back to its default group with `null`. Absent = no menu. */
  onMoveToSection?: (sectionId: string | null) => void;
}

/**
 * One sidebar row (§3.4): a selectable conversation with a hover-revealed star toggle. Unread rows are
 * BOLD and show a numeric count pill (`bg-primary`) on the right; a mention count shows a distinct
 * accent `@ N` pill. MUTED rows render dimmed and suppress the count pill entirely — but a mention is
 * still surfaced as a subtle dot so nothing is lost silently. The active row is highlighted with
 * `bg-sidebar-accent`. The star button is a nested control, so it stops propagation to avoid also
 * selecting the row. Channels show a hash (public) or lock (private); DMs show an avatar.
 */
export function ConversationRow({
  conversation,
  active,
  unread = 0,
  mentions = 0,
  online,
  sections = [],
  onSelect,
  onToggleStar,
  onMoveToSection,
}: ConversationRowProps) {
  const label = conversation.title;
  const muted = conversation.muted;
  const hasUnread = unread > 0;
  const hasMentions = mentions > 0;
  // Muted rows never raise the count pill; unread rows that aren't muted show it.
  const showCountPill = hasUnread && !muted;
  // A mention pill (with count) when not muted; a subtle dot when muted so it isn't lost.
  const showMentionPill = hasMentions && !muted;
  const showMutedMentionDot = hasMentions && muted;

  return (
    <div
      className={cn(
        'group/row flex items-center gap-1 rounded-md pr-1 transition-colors',
        active ? 'bg-sidebar-accent' : 'hover:bg-sidebar-accent/60',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <RowLeading conversation={conversation} online={online} />
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[13px]',
            // Bold when there's unread activity (Slack: unread = bold name). Otherwise medium; the
            // active row stays semibold. Muted rows dim regardless.
            hasUnread && !muted ? 'font-semibold' : active ? 'font-semibold' : 'font-medium',
            muted && 'text-muted-foreground',
          )}
        >
          {label}
        </span>

        {showMentionPill && (
          <span
            aria-label={`${mentions} mention${mentions === 1 ? '' : 's'}`}
            className="flex shrink-0 items-center justify-center gap-0.5 rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-5 text-primary-foreground"
          >
            <span aria-hidden="true">@</span>
            {mentions}
          </span>
        )}

        {showCountPill && !showMentionPill && (
          <span
            aria-label={`${unread} unread`}
            className="flex min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-5 text-primary-foreground"
          >
            {unread}
          </span>
        )}

        {showMutedMentionDot && (
          <span
            aria-label={`${mentions} mention${mentions === 1 ? '' : 's'}`}
            className="size-2 shrink-0 rounded-full bg-primary/70"
          />
        )}
      </button>
      {onMoveToSection && (
        <MoveToSectionMenu
          label={label}
          sections={sections}
          currentSectionId={conversation.sectionId}
          onMoveToSection={onMoveToSection}
        />
      )}
      <button
        type="button"
        aria-label={conversation.starred ? `Unstar ${label}` : `Star ${label}`}
        aria-pressed={conversation.starred}
        onClick={(e) => {
          e.stopPropagation();
          onToggleStar();
        }}
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-opacity hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          conversation.starred
            ? 'opacity-100'
            : 'opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100',
        )}
      >
        <Star
          className={cn('size-3.5', conversation.starred && 'fill-primary text-primary')}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

interface MoveToSectionMenuProps {
  label: string;
  sections: SidebarSectionVM[];
  currentSectionId?: string;
  onMoveToSection: (sectionId: string | null) => void;
}

/**
 * The row's hover-revealed "Move to section" control: a `Popover` listing the user's custom sections
 * plus "Remove from section" (only when the row is already in one). Picking a section calls
 * `onMoveToSection`; the current section is marked with a check and disabled. Accessible: labelled
 * trigger + a menu list. Stops propagation so opening it never also selects the row.
 */
function MoveToSectionMenu({
  label,
  sections,
  currentSectionId,
  onMoveToSection,
}: MoveToSectionMenuProps) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Move ${label} to a section`}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/row:opacity-100 data-[state=open]:opacity-100',
        )}
      >
        <FolderInput className="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-2" onClick={(e) => e.stopPropagation()}>
        {sections.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">No sections yet.</p>
        ) : (
          <ul
            aria-label="Move to section"
            className="max-h-64 space-y-0.5 overflow-auto scrollbar-soft"
          >
            {sections.map((section) => {
              const selected = section.id === currentSectionId;
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    disabled={selected}
                    onClick={() => onMoveToSection(section.id)}
                    className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-100"
                  >
                    <span className="min-w-0 flex-1 truncate">{section.name}</span>
                    {selected && (
                      <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {currentSectionId && (
          <button
            type="button"
            onClick={() => onMoveToSection(null)}
            className="mt-1 flex w-full items-center gap-2 rounded border-t border-border px-2 pt-2 text-left text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Remove from section
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
