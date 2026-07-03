'use client';

import { useId, useState } from 'react';
import { X } from 'lucide-react';

export interface LabelOption {
  id: string;
  name: string;
}

/**
 * Accessible label chips (Doc-2 UI-LABEL-001): each label is named in text (not colour-only)
 * and removable from the keyboard via a labelled button.
 */
export function LabelChips({
  labels,
  onRemove,
}: {
  labels: LabelOption[];
  onRemove?: (id: string) => void;
}) {
  if (labels.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Applied labels">
      {labels.map((l) => (
        <li key={l.id}>
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium">
            {l.name}
            {onRemove ? (
              <button
                type="button"
                onClick={() => onRemove(l.id)}
                aria-label={`Remove label ${l.name}`}
                className="rounded-full p-0.5 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Accessible multi-select label picker (Doc-2 UI-LABEL-002): an ARIA listbox supporting
 * multiple selection with keyboard, announcing the current selection count via a live region.
 */
export function LabelPicker({
  options,
  initialSelected = [],
  onChange,
}: {
  options: LabelOption[];
  initialSelected?: string[];
  onChange?: (selected: string[]) => void;
}) {
  const labelId = useId();
  const [selected, setSelected] = useState<string[]>(initialSelected);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      onChange?.(next);
      return next;
    });
  }

  return (
    <div>
      <p id={labelId} className="mb-1 text-sm font-medium">
        Apply labels
      </p>
      <ul
        role="listbox"
        aria-labelledby={labelId}
        aria-multiselectable="true"
        className="space-y-1"
      >
        {options.map((o) => {
          const isSelected = selected.includes(o.id);
          return (
            <li
              key={o.id}
              role="option"
              aria-selected={isSelected}
              tabIndex={0}
              onClick={() => toggle(o.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggle(o.id);
                }
              }}
              className="flex cursor-pointer items-center justify-between rounded-md border border-border px-3 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-primary aria-selected:text-primary-foreground"
            >
              <span>{o.name}</span>
              {isSelected ? <span aria-hidden="true">✓</span> : null}
            </li>
          );
        })}
      </ul>
      <p role="status" aria-live="polite" className="mt-2 text-xs text-muted-foreground">
        {selected.length} label{selected.length === 1 ? '' : 's'} selected
      </p>
    </div>
  );
}
