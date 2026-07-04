'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, cn, isSafeLinkUrl } from '@email-platform/ui';
import { Bookmark as BookmarkIcon, Plus, X } from 'lucide-react';
import { removeBookmarkAction } from '../actions';
import type { BookmarkVM } from '../view-models';
import { AddBookmarkModal } from './add-bookmark-modal';

export interface BookmarksBarProps {
  conversationId: string;
  bookmarks: BookmarkVM[];
}

/**
 * The conversation-scoped bookmarks bar (§4.3), rendered directly beneath the channel header. Each
 * bookmark is a chip whose label opens its URL in a new tab (`rel="noopener noreferrer"`); a trailing X
 * removes it. A "+" opens the add-bookmark modal. Channel-shared state — every member sees the same
 * chips. Our tokens, not Slack's colors. Renders as a thin strip even when empty (just the + trigger).
 */
export function BookmarksBar({ conversationId, bookmarks }: BookmarksBarProps) {
  const router = useRouter();
  const [addOpen, setAddOpen] = useState(false);

  const remove = async (bookmarkId: string) => {
    const result = await removeBookmarkAction(conversationId, bookmarkId);
    if (result.ok) router.refresh();
  };

  return (
    <div
      aria-label="Bookmarks"
      className="flex items-center gap-1 overflow-x-auto border-b border-border px-4 py-1.5 scrollbar-soft md:px-6"
    >
      {bookmarks.map((bookmark) => {
        // Defence in depth: never render an anchor for a scheme the guard rejects (the action already
        // blocks these on add, but a legacy/hand-edited row could carry one).
        const safe = isSafeLinkUrl(bookmark.url);
        return (
          <span
            key={bookmark.id}
            className="group inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card py-0.5 pl-2 pr-1 text-xs"
          >
            <BookmarkIcon className="size-3 text-muted-foreground" aria-hidden="true" />
            {safe ? (
              <a
                href={bookmark.url}
                target="_blank"
                rel="noopener noreferrer"
                className="max-w-[10rem] truncate text-foreground hover:underline"
              >
                {bookmark.label}
              </a>
            ) : (
              <span className="max-w-[10rem] truncate text-muted-foreground">{bookmark.label}</span>
            )}
            <button
              type="button"
              aria-label={`Remove ${bookmark.label}`}
              onClick={() => void remove(bookmark.id)}
              className={cn(
                'flex size-4 items-center justify-center rounded-full text-muted-foreground opacity-0 transition',
                'hover:bg-sidebar-accent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100',
              )}
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </span>
        );
      })}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 shrink-0 gap-1 px-2 text-xs text-muted-foreground"
        onClick={() => setAddOpen(true)}
      >
        <Plus className="size-3.5" aria-hidden="true" />
        Add a bookmark
      </Button>

      <AddBookmarkModal
        open={addOpen}
        onOpenChange={setAddOpen}
        conversationId={conversationId}
        onAdded={() => router.refresh()}
      />
    </div>
  );
}
