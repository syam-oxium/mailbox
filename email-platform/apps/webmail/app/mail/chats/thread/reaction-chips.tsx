'use client';

import { useState } from 'react';
import { cn } from '@email-platform/ui';
import { SmilePlus } from 'lucide-react';
import { EmojiPicker } from './emoji-picker';
import type { ReactionVM } from './types';

export interface ReactionChipsProps {
  reactions: ReactionVM[];
  /** Toggle the given emoji for the signed-in user on this message. */
  onReact: (emoji: string) => void;
}

/**
 * The reaction row under a message body: one chip per emoji (emoji + count). The signed-in user's
 * own reactions are highlighted; clicking a chip toggles it. A trailing "+" chip opens the
 * {@link EmojiPicker} to add a new reaction. Renders nothing but the "+" affordance when there are
 * no reactions yet — the parent decides whether to mount it.
 */
export function ReactionChips({ reactions, onReact }: ReactionChipsProps) {
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.count}${r.mine ? ', including you' : ''}`}
          onClick={() => onReact(r.emoji)}
          className={cn(
            'flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            r.mine
              ? 'border-primary/40 bg-primary/15 ring-1 ring-primary/40'
              : 'border-border bg-secondary hover:bg-sidebar-accent',
          )}
        >
          <span aria-hidden="true">{r.emoji}</span>
          <span className="tabular-nums font-medium">{r.count}</span>
        </button>
      ))}

      <div className="relative">
        <button
          type="button"
          aria-label="Add reaction"
          aria-haspopup="menu"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen((v) => !v)}
          className={cn(
            'flex h-6 items-center gap-0.5 rounded-full border border-border bg-card px-2 text-muted-foreground transition-colors',
            'hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          <SmilePlus className="size-3.5" aria-hidden="true" />
        </button>
        {pickerOpen && (
          <div className="absolute left-0 z-20 mt-1">
            <EmojiPicker
              onSelect={(emoji) => {
                setPickerOpen(false);
                onReact(emoji);
              }}
              onClose={() => setPickerOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
