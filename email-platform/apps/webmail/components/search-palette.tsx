'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Avatar, AvatarFallback, cn } from '@email-platform/ui';
import { Search, X, Mail, CornerDownLeft } from 'lucide-react';
import {
  searchSuggest,
  type SearchSuggestions,
  type ContactSuggestion,
  type ThreadSuggestion,
} from '@app/lib/mail-actions';
import { Highlight } from '@app/components/highlight';
import { initials, avatarClass, threadHref } from '@app/lib/ui-helpers';

const EMPTY: SearchSuggestions = { contacts: [], threads: [] };

type Item =
  | { kind: 'view' }
  | { kind: 'contact'; contact: ContactSuggestion }
  | { kind: 'thread'; thread: ThreadSuggestion };

/**
 * Notion-style search palette (Doc-1 SYS-MBX-005): a command overlay that opens from the sidebar
 * search (or ⌘K). As you type it shows "View all results", matching Contacts, and matching Threads,
 * each with the query highlighted. Enter opens the full results; a contact filters by sender; a
 * thread opens the conversation. Arrow keys move; Esc closes.
 */
export function SearchPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SearchSuggestions>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  const trimmed = query.trim();

  // Reset when closed; focus the input when opened.
  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    } else {
      setQuery('');
      setSuggestions(EMPTY);
      setActive(0);
    }
  }, [open]);

  // Debounced type-ahead.
  useEffect(() => {
    if (!open || trimmed.length === 0) {
      setSuggestions(EMPTY);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      searchSuggest(trimmed)
        .then((res) => {
          if (!cancelled) {
            setSuggestions(res);
            setActive(0);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed, open]);

  const items = useMemo<Item[]>(() => {
    if (trimmed.length === 0) return [];
    return [
      { kind: 'view' },
      ...suggestions.contacts.map((contact) => ({ kind: 'contact', contact }) as Item),
      ...suggestions.threads.map((thread) => ({ kind: 'thread', thread }) as Item),
    ];
  }, [trimmed, suggestions]);

  const clampedActive = Math.min(active, Math.max(0, items.length - 1));

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const activate = (item: Item) => {
    if (item.kind === 'view') go(`/mail/Inbox?q=${encodeURIComponent(trimmed)}`);
    else if (item.kind === 'contact')
      go(`/mail/Inbox?q=${encodeURIComponent(`from:${item.contact.email}`)}`);
    else go(threadHref(item.thread.threadId));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onOpenChange(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = items[clampedActive];
      if (item) activate(item);
    }
  };

  if (!open) return null;

  const optionId = (i: number) => `search-option-${i}`;
  let index = -1;
  const nextIndex = () => (index += 1);

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Search mail">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close search"
        tabIndex={-1}
        onClick={() => onOpenChange(false)}
        className="absolute inset-0 cursor-default bg-foreground/5"
      />

      <div className="absolute left-3 top-3 w-[34rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-border bg-card shadow-float">
        {/* Input */}
        <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="search-palette-input" className="sr-only">
            Search emails
          </label>
          <input
            id="search-palette-input"
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={items.length > 0}
            aria-controls="search-palette-list"
            aria-activedescendant={items.length > 0 ? optionId(clampedActive) : undefined}
            autoComplete="off"
            placeholder="Search emails..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            className="h-6 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {trimmed.length > 0 && (
          <ul
            id="search-palette-list"
            role="listbox"
            className="max-h-[70vh] overflow-auto py-1 scrollbar-soft"
          >
            {/* View all results */}
            {(() => {
              const i = nextIndex();
              return (
                <li
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === clampedActive}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => activate({ kind: 'view' })}
                  className={cn(
                    'mx-1 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm',
                    i === clampedActive ? 'bg-accent' : 'hover:bg-accent/60',
                  )}
                >
                  <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1 truncate">
                    View all results <span className="font-medium">“{trimmed}”</span>
                  </span>
                  <CornerDownLeft
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </li>
              );
            })()}

            {suggestions.contacts.length > 0 && (
              <li
                role="presentation"
                className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Contacts
              </li>
            )}
            {suggestions.contacts.map((contact) => {
              const i = nextIndex();
              return (
                <li
                  key={`c-${contact.email}`}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === clampedActive}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => activate({ kind: 'contact', contact })}
                  className={cn(
                    'mx-1 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm',
                    i === clampedActive ? 'bg-accent' : 'hover:bg-accent/60',
                  )}
                >
                  <Avatar className="size-6 shrink-0">
                    <AvatarFallback
                      className={cn('text-[10px] font-semibold', avatarClass(contact.email))}
                    >
                      {initials(contact.email)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">
                      <Highlight text={contact.name} query={trimmed} />
                    </span>{' '}
                    <span className="text-muted-foreground">
                      <Highlight text={contact.email} query={trimmed} />
                    </span>
                  </span>
                </li>
              );
            })}

            {suggestions.threads.length > 0 && (
              <li
                role="presentation"
                className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Threads
              </li>
            )}
            {suggestions.threads.map((thread) => {
              const i = nextIndex();
              return (
                <li
                  key={`t-${thread.threadId}`}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === clampedActive}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => activate({ kind: 'thread', thread })}
                  className={cn(
                    'mx-1 flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-sm',
                    i === clampedActive ? 'bg-accent' : 'hover:bg-accent/60',
                  )}
                >
                  <Mail
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      <Highlight text={thread.subject} query={trimmed} />
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      <Highlight text={thread.participants.join(', ')} query={trimmed} />
                    </span>
                  </span>
                </li>
              );
            })}

            {!loading && suggestions.contacts.length === 0 && suggestions.threads.length === 0 && (
              <li
                role="presentation"
                className="px-3 py-6 text-center text-sm text-muted-foreground"
              >
                No matches — press Enter to search everything.
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
