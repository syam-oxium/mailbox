'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Input, cn } from '@email-platform/ui';

/** A curated set of common chat reactions (name used for search). No external emoji library. */
const COMMON_EMOJI: readonly { emoji: string; name: string }[] = [
  { emoji: '👍', name: 'thumbs up like yes' },
  { emoji: '👎', name: 'thumbs down no dislike' },
  { emoji: '❤️', name: 'heart love red' },
  { emoji: '🎉', name: 'party tada celebrate' },
  { emoji: '🔥', name: 'fire lit hot' },
  { emoji: '😂', name: 'joy laugh lol funny' },
  { emoji: '😄', name: 'smile happy grin' },
  { emoji: '😮', name: 'wow surprised open mouth' },
  { emoji: '😢', name: 'cry sad tear' },
  { emoji: '🙏', name: 'pray thanks please' },
  { emoji: '👀', name: 'eyes looking watching' },
  { emoji: '✅', name: 'check done complete yes' },
  { emoji: '❌', name: 'cross wrong no error' },
  { emoji: '🚀', name: 'rocket ship launch ship-it' },
  { emoji: '💯', name: 'hundred perfect score' },
  { emoji: '🤔', name: 'thinking hmm consider' },
  { emoji: '👏', name: 'clap applause bravo' },
  { emoji: '💪', name: 'muscle strong flex' },
  { emoji: '🙌', name: 'raised hands celebrate praise' },
  { emoji: '😅', name: 'sweat nervous phew' },
  { emoji: '🎯', name: 'target bullseye goal' },
  { emoji: '⭐', name: 'star favourite' },
  { emoji: '💡', name: 'idea bulb light' },
  { emoji: '☕', name: 'coffee break' },
];

export interface EmojiPickerProps {
  /** Called with the chosen emoji character. */
  onSelect: (emoji: string) => void;
  /** Called when the popover requests dismissal (Escape / outside click). */
  onClose: () => void;
  /** Show the search box (default true). */
  searchable?: boolean;
}

/**
 * A compact emoji grid rendered as a small popover panel. Self-contained (no Radix Popover exists in
 * our design system): the caller owns anchoring/positioning; this component owns Escape + outside
 * click dismissal and the optional search filter.
 */
export function EmojiPicker({ onSelect, onClose, searchable = true }: EmojiPickerProps) {
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMON_EMOJI;
    return COMMON_EMOJI.filter((e) => e.name.includes(q) || e.emoji === q);
  }, [query]);

  return (
    <div
      ref={rootRef}
      role="menu"
      aria-label="Pick an emoji"
      className="w-56 rounded-md border border-border bg-card p-2 shadow-md"
    >
      {searchable && (
        <div className="mb-2">
          <label htmlFor="emoji-search" className="sr-only">
            Search emoji
          </label>
          <Input
            id="emoji-search"
            autoFocus
            value={query}
            placeholder="Search"
            className="h-7 text-xs"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      {filtered.length === 0 ? (
        <p className="px-1 py-2 text-xs text-muted-foreground">No emoji found.</p>
      ) : (
        <div className="grid grid-cols-6 gap-0.5">
          {filtered.map((e) => (
            <button
              key={e.emoji}
              type="button"
              role="menuitem"
              aria-label={e.name.split(' ')[0]}
              title={e.name.split(' ')[0]}
              onClick={() => onSelect(e.emoji)}
              className={cn(
                'flex size-8 items-center justify-center rounded text-lg transition-colors',
                'hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              )}
            >
              <span aria-hidden="true">{e.emoji}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
