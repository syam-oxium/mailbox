'use client';

import { useState } from 'react';
import { Popover, PopoverTrigger, PopoverContent } from '@email-platform/ui';
import { Pin } from 'lucide-react';
import { formatListTime } from '@app/lib/ui-helpers';
import { listPinnedAction } from '../actions';
import type { MessageVM } from '../thread/types';

export interface PinnedPanelProps {
  conversationId: string;
  /** Pinned message count from the server-rendered conversation VM (drives the affordance + badge). */
  count: number;
  /** Jump to a pinned message in the timeline (the shell scrolls its row into view). */
  onJumpToMessage: (messageId: string) => void;
}

/**
 * The channel-header "Pinned" affordance (§4.1): a pin icon + count that opens a popover listing the
 * conversation's pinned messages. Clicking a row jumps to it in the timeline. The list is fetched on
 * open via `listPinnedAction` (which re-authorizes with `canSee`). Our tokens, not Slack's colors.
 */
export function PinnedPanel({ conversationId, count, onJumpToMessage }: PinnedPanelProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<MessageVM[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    const result = await listPinnedAction(conversationId);
    setLoading(false);
    if (result.ok && result.pinned) setItems(result.pinned);
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) void load();
  };

  const previewOf = (message: MessageVM): string =>
    message.format === 'html' ? message.body.replace(/<[^>]*>/g, '') : message.body;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${count} pinned`}
          className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Pin className="size-3.5" aria-hidden="true" />
          {count}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="w-80 p-0">
        <p className="border-b border-border px-3 py-2 text-xs font-semibold text-muted-foreground">
          Pinned
        </p>
        {loading ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">Loading…</p>
        ) : items.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">Nothing pinned yet.</p>
        ) : (
          <ul aria-label="Pinned messages" className="max-h-72 overflow-auto py-1 scrollbar-soft">
            {items.map((message) => (
              <li key={message.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onJumpToMessage(message.id);
                  }}
                  className="flex w-full flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-sidebar-accent"
                >
                  <span className="flex items-baseline gap-2">
                    <span className="text-xs font-semibold">
                      {message.senderName || message.senderEmail}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {formatListTime(message.createdAt)}
                    </span>
                  </span>
                  <span className="line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                    {previewOf(message)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
