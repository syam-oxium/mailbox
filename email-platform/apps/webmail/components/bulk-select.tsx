'use client';

import { useMemo, useState, type ReactNode } from 'react';

export interface BulkItem {
  id: string;
  label: string;
}

export interface BulkAction {
  id: string;
  label: string;
  onRun: (ids: string[]) => void;
  /** Destructive/irreversible actions should be confirmed before running (UI-A11Y-055). */
  confirm?: boolean;
}

/**
 * Bulk select + bulk actions (Doc-2 UI-QUEUE-004): keyboard-operable selection with select-all,
 * an announced selection count, and a bulk action bar. Destructive actions can require confirmation.
 */
export function SelectableList({
  items,
  actions,
  renderItem,
}: {
  items: BulkItem[];
  actions: BulkAction[];
  renderItem?: (item: BulkItem) => ReactNode;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pendingConfirm, setPendingConfirm] = useState<BulkAction | null>(null);

  const allSelected = items.length > 0 && selected.size === items.length;
  const someSelected = selected.size > 0 && !allSelected;

  const selectedIds = useMemo(() => [...selected], [selected]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) =>
      prev.size === items.length ? new Set() : new Set(items.map((i) => i.id)),
    );
  }

  function runAction(action: BulkAction) {
    if (action.confirm) {
      setPendingConfirm(action);
      return;
    }
    action.onRun(selectedIds);
    setSelected(new Set());
  }

  return (
    <div>
      <div className="flex items-center gap-3 border-b border-border px-3 py-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = someSelected;
            }}
            onChange={toggleAll}
            aria-label="Select all conversations"
          />
          Select all
        </label>
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {selected.size} selected
        </p>
        {selected.size > 0 ? (
          <div className="ml-auto flex items-center gap-2" aria-label="Bulk actions">
            {actions.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => runAction(a)}
                className="rounded-md border border-border px-2 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {a.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <ul>
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2 border-b border-border px-3 py-2">
            <input
              type="checkbox"
              checked={selected.has(item.id)}
              onChange={() => toggle(item.id)}
              aria-label={`Select ${item.label}`}
            />
            {renderItem ? renderItem(item) : <span className="text-sm">{item.label}</span>}
          </li>
        ))}
      </ul>

      {pendingConfirm ? (
        <div
          role="alertdialog"
          aria-label={`Confirm ${pendingConfirm.label}`}
          className="mt-2 rounded-lg border border-destructive/40 p-3"
        >
          <p className="text-sm">
            {pendingConfirm.label} {selected.size} conversation(s)? This can’t be undone.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="rounded-md bg-destructive px-3 py-1 text-sm text-destructive-foreground"
              onClick={() => {
                pendingConfirm.onRun(selectedIds);
                setSelected(new Set());
                setPendingConfirm(null);
              }}
            >
              Confirm
            </button>
            <button
              type="button"
              className="rounded-md border border-border px-3 py-1 text-sm"
              onClick={() => setPendingConfirm(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
