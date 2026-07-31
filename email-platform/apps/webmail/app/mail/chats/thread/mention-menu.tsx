'use client';

import { useEffect, useRef } from 'react';
import { Avatar, AvatarFallback, cn } from '@email-platform/ui';
import { avatarClass } from '@app/lib/ui-helpers';
import type { MentionPerson } from './mentions';

/**
 * The "@" people menu (WhatsApp-style). Pure presentation: the composer owns the token, the
 * filtered people list, and the active index (it handles ArrowUp/Down/Enter/Tab/Escape on the
 * textarea so focus never leaves the input). Mouse users hover to move the highlight and click
 * (mousedown, so the caret never blinks away) to mention someone.
 */

/** 1–2 letter initials for the avatar fallback from a name or email. */
function initialsOf(seed: string): string {
  const parts = seed.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : seed.slice(0, 2);
  return letters.toUpperCase();
}

export interface MentionMenuProps {
  people: MentionPerson[];
  activeIndex: number;
  onHover: (index: number) => void;
  onSelect: (person: MentionPerson) => void;
}

export function MentionMenu({ people, activeIndex, onHover, onSelect }: MentionMenuProps) {
  const listRef = useRef<HTMLDivElement | null>(null);

  // Keep the keyboard-highlighted row visible. (Optional call: jsdom has no scrollIntoView.)
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  if (people.length === 0) return null;

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Mention someone"
      className="absolute bottom-full left-0 z-30 mb-2 max-h-64 w-72 overflow-y-auto rounded-2xl border border-border bg-popover p-1.5 shadow-lg"
    >
      {people.map((person, index) => {
        const active = index === activeIndex;
        return (
          <button
            key={person.email}
            type="button"
            role="option"
            aria-selected={active}
            data-index={index}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(person);
            }}
            onMouseEnter={() => onHover(index)}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors',
              active ? 'bg-accent' : 'hover:bg-accent/60',
            )}
          >
            <Avatar className="size-7 shrink-0">
              <AvatarFallback
                className={cn('text-[10px] font-semibold', avatarClass(person.email))}
              >
                {initialsOf(person.name || person.email)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-foreground">
                {person.name}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{person.email}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
