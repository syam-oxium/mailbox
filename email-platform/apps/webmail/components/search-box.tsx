'use client';

import { useId, useMemo, useState, type ReactNode } from 'react';
import { Input } from '@email-platform/ui';

export interface SearchItem {
  id: string;
  text: string;
}

/**
 * Accessible search (Doc-2 UI-SEARCH-001/002/003):
 * - input has a real label
 * - result count changes announced via a polite live region
 * - matches highlighted with a non-colour cue (underline + bold <mark>)
 */
export function SearchBox({
  items,
  label = 'Search mail',
  placeholder,
}: {
  items: SearchItem[];
  label?: string;
  placeholder?: string;
}) {
  const inputId = useId();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => i.text.toLowerCase().includes(q));
  }, [items, query]);

  return (
    <div>
      <label htmlFor={inputId} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <Input
        id={inputId}
        type="search"
        value={query}
        placeholder={placeholder}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p role="status" aria-live="polite" className="mt-2 text-sm text-muted-foreground">
        {query.trim()
          ? `${results.length} result${results.length === 1 ? '' : 's'} for “${query.trim()}”`
          : `${items.length} message${items.length === 1 ? '' : 's'}`}
      </p>
      <ul className="mt-2 space-y-1">
        {results.map((r) => (
          <li key={r.id} className="text-sm">
            {highlight(r.text, query.trim())}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Non-colour highlight: <mark> styled with underline + bold so it is perceivable without colour. */
function highlight(text: string, query: string): ReactNode {
  if (!query) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-highlight font-bold underline decoration-2">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length)}
    </>
  );
}
