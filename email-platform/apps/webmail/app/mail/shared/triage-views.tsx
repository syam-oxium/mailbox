'use client';

import { useId, useState } from 'react';
import type { TriageView } from '@app/lib/view-model';

const VIEWS: { id: TriageView; label: string }[] = [
  { id: 'mine', label: 'Mine' },
  { id: 'unassigned', label: 'Unassigned' },
  { id: 'all', label: 'All open' },
  { id: 'closed', label: 'Closed' },
];

/** Canonical triage views as deep-linkable nav (Doc-2 UI-IA-001/004). */
export function TriageNav({
  current,
  basePath = '/mail/shared',
}: {
  current: TriageView;
  basePath?: string;
}) {
  return (
    <nav aria-label="Triage views">
      <ul className="inline-flex flex-wrap gap-1 rounded-full border border-border bg-secondary/60 p-1">
        {VIEWS.map((v) => {
          const active = v.id === current;
          return (
            <li key={v.id}>
              <a
                href={`${basePath}?view=${v.id}`}
                aria-current={active ? 'page' : undefined}
                className="inline-flex min-h-[34px] items-center rounded-full px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-soft"
              >
                {v.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Advanced search form for non-operator users (Doc-2 UI-SEARCH-003): labelled, keyboard-operable. */
export function AdvancedSearchForm({ onSearch }: { onSearch?: (query: string) => void }) {
  const ids = useId();
  const [state, setState] = useState({
    text: '',
    from: '',
    subject: '',
    unread: false,
    attachment: false,
  });

  function buildQuery(): string {
    const parts: string[] = [];
    if (state.from) parts.push(`from:${state.from}`);
    if (state.subject) parts.push(`subject:${state.subject}`);
    if (state.unread) parts.push('is:unread');
    if (state.attachment) parts.push('has:attachment');
    if (state.text) parts.push(state.text);
    return parts.join(' ');
  }

  return (
    <form
      aria-label="Advanced search"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch?.(buildQuery());
      }}
      className="space-y-3"
    >
      <div>
        <label htmlFor={`${ids}-text`} className="mb-1 block text-sm font-medium">
          Contains words
        </label>
        <input
          id={`${ids}-text`}
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          value={state.text}
          onChange={(e) => setState((s) => ({ ...s, text: e.target.value }))}
        />
      </div>
      <div>
        <label htmlFor={`${ids}-from`} className="mb-1 block text-sm font-medium">
          From
        </label>
        <input
          id={`${ids}-from`}
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          value={state.from}
          onChange={(e) => setState((s) => ({ ...s, from: e.target.value }))}
        />
      </div>
      <div>
        <label htmlFor={`${ids}-subject`} className="mb-1 block text-sm font-medium">
          Subject
        </label>
        <input
          id={`${ids}-subject`}
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          value={state.subject}
          onChange={(e) => setState((s) => ({ ...s, subject: e.target.value }))}
        />
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Filters</legend>
        <label className="mr-4 inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={state.unread}
            onChange={(e) => setState((s) => ({ ...s, unread: e.target.checked }))}
          />
          Unread only
        </label>
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={state.attachment}
            onChange={(e) => setState((s) => ({ ...s, attachment: e.target.checked }))}
          />
          Has attachment
        </label>
      </fieldset>
      <button
        type="submit"
        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
      >
        Search
      </button>
    </form>
  );
}
