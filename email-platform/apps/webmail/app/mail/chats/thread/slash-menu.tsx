'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@email-platform/ui';
import {
  CalendarPlus,
  Code,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Minus,
  TextQuote,
  type LucideIcon,
} from 'lucide-react';
import type { SlashCommand, SlashCommandId } from './slash-commands';

/**
 * The Notion-style "/" command menu. Pure presentation: the composer owns the token, the filtered
 * command list, and the active index (it also handles ArrowUp/Down/Enter/Tab/Escape on the
 * textarea so focus never leaves the input). Mouse users hover to move the highlight and click to
 * run a command; the composer closes the menu on outside click via the textarea losing the token.
 */

const ICONS: Record<SlashCommandId, LucideIcon> = {
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  bullet: List,
  numbered: ListOrdered,
  quote: TextQuote,
  divider: Minus,
  code: Code,
  calendar: CalendarPlus,
};

export interface SlashMenuProps {
  commands: SlashCommand[];
  activeIndex: number;
  onHover: (index: number) => void;
  onSelect: (command: SlashCommand) => void;
}

export function SlashMenu({ commands, activeIndex, onHover, onSelect }: SlashMenuProps) {
  const listRef = useRef<HTMLDivElement | null>(null);

  // Keep the keyboard-highlighted row visible as ArrowUp/Down moves it through a long list.
  // (Optional call: jsdom has no scrollIntoView.)
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  if (commands.length === 0) return null;

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Message commands"
      className="absolute bottom-full left-0 z-30 mb-2 max-h-72 w-72 overflow-y-auto rounded-2xl border border-border bg-popover p-1.5 shadow-lg"
    >
      {commands.map((command, index) => {
        const Icon = ICONS[command.id];
        const active = index === activeIndex;
        return (
          <button
            key={command.id}
            type="button"
            role="option"
            aria-selected={active}
            data-index={index}
            // Mousedown (not click) so the textarea keeps focus and the caret never blinks away.
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(command);
            }}
            onMouseEnter={() => onHover(index)}
            className={cn(
              'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors',
              active ? 'bg-accent' : 'hover:bg-accent/60',
            )}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-foreground">
                {command.label}
              </span>
              <span className="block truncate text-xs text-muted-foreground">{command.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
