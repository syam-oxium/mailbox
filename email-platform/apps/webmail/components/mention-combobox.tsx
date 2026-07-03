'use client';

import { useId, useMemo, useRef, useState } from 'react';

export interface Person {
  id: string;
  name: string;
}

/**
 * Accessible @mention autocomplete (Doc-2 UI-COLLAB-004, UI-A11Y-093): implements the ARIA
 * combobox pattern (combobox + listbox + aria-activedescendant) and notifies on selection.
 */
export function MentionCombobox({
  people,
  onMention,
}: {
  people: Person[];
  onMention: (person: Person) => void;
}) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = query.toLowerCase();
    return people.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [people, query]);

  function select(person: Person) {
    onMention(person);
    setQuery('');
    setOpen(false);
    setActiveIndex(0);
  }

  return (
    <div>
      <label htmlFor={`${listId}-input`} className="mb-1 block text-sm font-medium">
        Mention a teammate
      </label>
      <input
        id={`${listId}-input`}
        ref={inputRef}
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && matches[activeIndex] ? `${listId}-opt-${matches[activeIndex].id}` : undefined
        }
        value={query}
        placeholder="@name"
        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActiveIndex(0);
        }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((i) => Math.min(i + 1, matches.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (matches[activeIndex]) select(matches[activeIndex]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {open && matches.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Teammates"
          className="mt-1 rounded-lg border border-border bg-popover"
        >
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-opt-${p.id}`}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                select(p);
              }}
              className="cursor-pointer px-3 py-1.5 text-sm aria-selected:bg-primary aria-selected:text-primary-foreground"
            >
              {p.name}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
