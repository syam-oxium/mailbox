'use client';

import type { ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@email-platform/ui';
import type { ConversationVM } from '../view-models';

/** A conversation paired with its live unread count, for ordering within a section. */
export interface OrderableRow {
  conversation: ConversationVM;
  unread: number;
}

/**
 * Stable sidebar ordering within a section (§3.4). Priority, high→low:
 *   1. Unread, non-muted rows first (they carry a badge and deserve attention).
 *   2. Then everything else by most-recent activity (`createdAt` as the available proxy, newest first).
 *   3. Muted rows always sink to the bottom, regardless of unread.
 * Ties fall back to the input order (stable) so rows don't jitter between renders. Pure — the input
 * array is never mutated (a shallow copy is sorted).
 */
export function orderConversations(rows: readonly OrderableRow[]): ConversationVM[] {
  const withIndex = rows.map((row, index) => ({ ...row, index }));
  const rank = (row: OrderableRow): number => {
    if (row.conversation.muted) return 2; // muted always last
    if (row.unread > 0) return 0; // unread first
    return 1; // read, unmuted
  };
  withIndex.sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    // Within the same rank, most-recent activity first (newest createdAt), then stable input order.
    const byRecency = b.conversation.createdAt.localeCompare(a.conversation.createdAt);
    if (byRecency !== 0) return byRecency;
    return a.index - b.index;
  });
  return withIndex.map((row) => row.conversation);
}

export interface SidebarSectionProps {
  /** Section heading, e.g. "Channels" (rendered uppercase). */
  title: string;
  /** Optional trailing control (e.g. a '+' create button) shown to the right of the heading. */
  action?: ReactNode;
  /** Shown when the section has no rows. */
  emptyLabel?: string;
  /** Number of rows in `children`; when 0 the `emptyLabel` is rendered instead. */
  count: number;
  /** When true, the heading becomes a toggle with a chevron and the rows can be hidden. */
  collapsible?: boolean;
  /** Whether the section is currently collapsed (rows hidden). Only meaningful when `collapsible`. */
  collapsed?: boolean;
  /** Toggle handler for the collapsible heading. Required for the header to be interactive. */
  onToggleCollapsed?: () => void;
  children?: ReactNode;
}

/**
 * A titled sidebar section (Starred / Channels / Direct messages, or a custom section) with an
 * optional trailing action. Renders `emptyLabel` when `count` is 0. When `collapsible`, the heading is
 * a button with a chevron (right = collapsed, down = expanded) that toggles `onToggleCollapsed`, and
 * the rows are hidden while `collapsed`. Slack layout, our tokens.
 */
export function SidebarSection({
  title,
  action,
  emptyLabel,
  count,
  collapsible = false,
  collapsed = false,
  onToggleCollapsed,
  children,
}: SidebarSectionProps) {
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  const heading = (
    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {title}
    </h2>
  );
  return (
    <section aria-label={title} className="mb-4">
      <div className="group/section-head mb-1 flex items-center justify-between px-2">
        {collapsible ? (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            className="group/section -mx-1 flex min-w-0 items-center gap-1 rounded px-1 py-0.5 text-left transition-colors hover:bg-sidebar-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Chevron
              className="size-3 shrink-0 text-muted-foreground transition-colors group-hover/section:text-foreground"
              aria-hidden="true"
            />
            {heading}
          </button>
        ) : (
          heading
        )}
        {action}
      </div>
      {collapsible && collapsed ? null : count === 0 ? (
        emptyLabel ? (
          <p className={cn('px-2 py-1 text-xs text-muted-foreground')}>{emptyLabel}</p>
        ) : null
      ) : (
        <ul className="space-y-0.5">{children}</ul>
      )}
    </section>
  );
}
