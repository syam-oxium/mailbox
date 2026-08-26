'use client';

/**
 * Field properties panel — swaps into the panel slot when a field is selected (the charted
 * anatomy: RECIPIENT → type config → SETTINGS → ACTIONS). Every edit re-renders the canvas
 * field instantly.
 */

import { Button, Input, cn } from '@email-platform/ui';
import { Copy, Minus, Plus, Trash2, X } from 'lucide-react';
import type { FieldBlock } from '@email-platform/doc-authoring/domain/blocks';
import { duplicateAt, fieldTypeLabel, removeAnywhere, updateAnywhere } from './block-ops';
import { useEditor } from './editor-context';

export function FieldPanel({ block }: { block: FieldBlock }) {
  const { doc, api, select } = useEditor();
  const role = doc.roles.find((r) => r.id === block.roleId);
  const change = (updater: (f: FieldBlock) => FieldBlock, coalesceKey?: string) =>
    api.apply(
      (d) => ({
        ...d,
        content: updateAnywhere(d.content, block.id, (b) => updater(b as FieldBlock)),
      }),
      coalesceKey,
    );
  const isChoice = block.fieldType === 'radio' || block.fieldType === 'dropdown';
  const hasPlaceholder = block.fieldType === 'text' || block.fieldType === 'dropdown';

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <span
            className="size-2.5 rounded-full"
            style={{ backgroundColor: role?.color ?? '#0f9d6a' }}
          />
          {fieldTypeLabel(block.fieldType)}
        </h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close field settings"
          onClick={() => select(null)}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </header>

      <Section title="Recipient">
        <select
          value={block.roleId}
          onChange={(e) => change((f) => ({ ...f, roleId: e.target.value }))}
          aria-label="Assign to recipient"
          className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
        >
          {doc.roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {role && (
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {doc.bindings.find((b) => b.roleId === role.id)?.email || 'No email bound yet'}
          </p>
        )}
      </Section>

      <Section title="Label">
        <Input
          value={block.label}
          onChange={(e) => change((f) => ({ ...f, label: e.target.value }), `flabel:${block.id}`)}
          placeholder="Field label"
          className="h-9"
        />
      </Section>

      {hasPlaceholder && (
        <Section title="Placeholder">
          <Input
            value={block.placeholder ?? ''}
            onChange={(e) =>
              change(
                (f) => ({ ...f, placeholder: e.target.value || undefined }),
                `fplace:${block.id}`,
              )
            }
            placeholder={block.fieldType === 'dropdown' ? 'Select an option' : 'Ghost text'}
            className="h-9"
          />
        </Section>
      )}

      {isChoice && (
        <Section title="Options">
          <div className="space-y-1.5">
            {(block.options ?? []).map((option, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <Input
                  value={option}
                  onChange={(e) =>
                    change(
                      (f) => ({
                        ...f,
                        options: (f.options ?? []).map((o, j) => (j === i ? e.target.value : o)),
                      }),
                      `fopt:${block.id}:${i}`,
                    )
                  }
                  aria-label={`Option ${i + 1}`}
                  className="h-8 flex-1 text-sm"
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove option ${i + 1}`}
                  disabled={(block.options?.length ?? 0) <= 1}
                  onClick={() =>
                    change((f) => ({
                      ...f,
                      options: (f.options ?? []).filter((_, j) => j !== i),
                    }))
                  }
                >
                  <Minus className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              disabled={(block.options?.length ?? 0) >= 20}
              onClick={() =>
                change((f) => ({
                  ...f,
                  options: [...(f.options ?? []), `Option ${(f.options?.length ?? 0) + 1}`],
                }))
              }
            >
              <Plus className="mr-1 size-3.5" aria-hidden="true" />
              Add option
            </Button>
          </div>
        </Section>
      )}

      <Section title="Settings">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={block.required}
            onChange={(e) => change((f) => ({ ...f, required: e.target.checked }))}
          />
          Required
        </label>
        <p className="mt-1 text-xs text-muted-foreground">
          Required fields block the recipient from signing until completed.
        </p>
      </Section>

      <Section title="Field ID">
        <p className="truncate rounded-md bg-muted px-2 py-1.5 font-mono text-xs text-muted-foreground">
          {block.id}
        </p>
      </Section>

      <Section title="Actions">
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => api.apply((d) => ({ ...d, content: duplicateAt(d.content, block.id) }))}
          >
            <Copy className="mr-1 size-3.5" aria-hidden="true" />
            Duplicate
          </Button>
          <Button
            variant="outline"
            size="sm"
            className={cn('flex-1 text-destructive hover:text-destructive')}
            onClick={() => {
              api.apply((d) => ({ ...d, content: removeAnywhere(d.content, block.id) }));
              select(null);
            }}
          >
            <Trash2 className="mr-1 size-3.5" aria-hidden="true" />
            Delete
          </Button>
        </div>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h4>
      {children}
    </section>
  );
}
