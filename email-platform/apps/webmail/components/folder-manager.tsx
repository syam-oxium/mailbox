'use client';

import { useId, useState } from 'react';
import { Button, Input } from '@email-platform/ui';
import { X } from 'lucide-react';
import { addLabel, createFolderModel, removeLabel, type FolderModel } from '@app/lib/view-model';

/**
 * Folder/label model surface (Doc-2 UI-LABEL-004/005): exposes immutable system folders and full
 * CRUD for user labels, with accessible forms and announced results.
 */
export function FolderManager({ initial }: { initial?: FolderModel }) {
  const inputId = useId();
  const [model, setModel] = useState<FolderModel>(initial ?? createFolderModel());
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  function onAdd(e: React.FormEvent) {
    e.preventDefault();
    try {
      const next = addLabel(model, name);
      setModel(next);
      setStatus(`Label “${name.trim()}” added.`);
      setError('');
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add label.');
    }
  }

  return (
    <div className="space-y-4">
      <section aria-labelledby="sys-h">
        <h3
          id="sys-h"
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          System folders
        </h3>
        <ul className="mt-2 flex flex-wrap gap-2">
          {model.system.map((f) => (
            <li
              key={f}
              className="rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium"
            >
              {f}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="lbl-h">
        <h3
          id="lbl-h"
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Your labels
        </h3>
        <ul className="mt-2 flex flex-wrap gap-2">
          {model.userLabels.length === 0 ? (
            <li className="text-xs text-muted-foreground">No labels yet.</li>
          ) : (
            model.userLabels.map((l) => (
              <li
                key={l}
                className="inline-flex items-center gap-1 rounded-full bg-highlight/40 py-1 pl-3 pr-1.5 text-xs font-medium text-highlight-foreground"
              >
                {l}
                <button
                  type="button"
                  aria-label={`Delete label ${l}`}
                  onClick={() => {
                    setModel((m) => removeLabel(m, l));
                    setStatus(`Label “${l}” deleted.`);
                  }}
                  className="flex size-4 items-center justify-center rounded-full hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </li>
            ))
          )}
        </ul>

        <form onSubmit={onAdd} className="mt-4 flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium">
              New label
            </label>
            <Input
              id={inputId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Follow up"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${inputId}-err` : undefined}
            />
            {error ? (
              <p id={`${inputId}-err`} role="alert" className="mt-1.5 text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <Button type="submit">Add</Button>
        </form>
      </section>

      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
