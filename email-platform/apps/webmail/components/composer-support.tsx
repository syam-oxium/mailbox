'use client';

import { useId, useState } from 'react';
import { ShieldCheck } from 'lucide-react';

export type ComposeMode = 'reply' | 'note';

/**
 * Reply vs internal-note switch (Doc-2 UI-COLLAB-003, UI-RISK-04): the two modes are visually AND
 * programmatically distinct, so an internal note can never be mistaken for a customer reply.
 */
export function ComposeModeSwitch({
  mode,
  onChange,
}: {
  mode: ComposeMode;
  onChange: (m: ComposeMode) => void;
}) {
  return (
    <fieldset>
      <legend className="sr-only">Message type</legend>
      <div
        role="radiogroup"
        aria-label="Message type"
        className="inline-flex rounded-lg border border-border p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'reply'}
          onClick={() => onChange('reply')}
          className="rounded-md px-3 py-1 text-sm aria-checked:bg-primary aria-checked:text-primary-foreground"
        >
          Reply to customer
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'note'}
          onClick={() => onChange('note')}
          className="rounded-md px-3 py-1 text-sm aria-checked:bg-warning aria-checked:text-warning-foreground"
        >
          Internal note
        </button>
      </div>
      <p
        data-mode={mode}
        className="mt-1 text-xs text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        {mode === 'reply'
          ? 'This will be sent to the customer.'
          : 'Internal only — the customer will NOT see this.'}
      </p>
    </fieldset>
  );
}

/**
 * "From" clarity (Doc-2 UI-COMP-001, UI-RISK-05): always shows and sends as the team address, with a
 * verification badge, so a reply is never accidentally sent from a personal address.
 */
export function FromField({ teamAddress }: { teamAddress: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        From
      </label>
      <div className="flex items-center gap-2 rounded-lg border border-input bg-muted px-3 py-2 text-sm">
        <ShieldCheck className="size-4 text-success" aria-hidden="true" />
        <span id={id} className="font-medium">
          {teamAddress}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">Verified team address</span>
      </div>
      <input type="hidden" name="from" value={teamAddress} readOnly />
    </div>
  );
}

export interface Template {
  id: string;
  name: string;
  body: string;
}

/**
 * Inline templates/snippets (Doc-2 UI-PRIN-007): surface the common path to reduce time-to-respond.
 */
export function TemplateInserter({
  templates,
  onInsert,
}: {
  templates: Template[];
  onInsert: (body: string) => void;
}) {
  const id = useId();
  const [value, setValue] = useState('');
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        Insert template
      </label>
      <select
        id={id}
        value={value}
        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
        onChange={(e) => {
          const t = templates.find((x) => x.id === e.target.value);
          setValue(e.target.value);
          if (t) onInsert(t.body);
        }}
      >
        <option value="">Choose…</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </div>
  );
}
