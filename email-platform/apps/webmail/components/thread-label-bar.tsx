'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { cn } from '@email-platform/ui';
import { Tag, Plus } from 'lucide-react';
import { labelThread } from '@app/lib/mail-actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

/** Sub-header under the reading-pane title: applied labels + an "Add label" affordance (UI-LABEL). */
export function ThreadLabelBar({ threadId, labels }: { threadId: string; labels: string[] }) {
  const [state, formAction] = useFormState(labelThread, EMPTY_RESULT);
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]">
      {labels.map((l) => (
        <span
          key={l}
          className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
        >
          <Tag className="size-3" aria-hidden="true" />
          {l}
        </span>
      ))}

      {adding ? (
        <form action={formAction} className="flex items-center gap-1.5" noValidate>
          <input type="hidden" name="threadId" value={threadId} />
          <label htmlFor="tlb-label" className="sr-only">
            New label
          </label>
          <input
            id="tlb-label"
            name="label"
            autoFocus
            placeholder="Label name"
            className="h-7 w-36 rounded-md border border-input bg-card px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setAdding(false);
            }}
          />
          <SubmitButton size="sm" className="h-7 rounded-md px-2 text-xs">
            Add
          </SubmitButton>
          <div className="sr-only">
            <FormStatus result={state} />
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className={cn(
            'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          <Plus className="size-3.5" aria-hidden="true" />
          Add label
        </button>
      )}
    </div>
  );
}
