'use client';

/**
 * Variables panel: the registry over the same store as the canvas chips. Groups are DERIVED from
 * occurrence counts (used vs not-used), values propagate document-wide the moment they're
 * committed, and "Insert" drops a chip at the caret of the focused text block.
 */

import { useMemo, useState } from 'react';
import { Button, Input, cn } from '@email-platform/ui';
import { CornerDownLeft, Plus, Trash2 } from 'lucide-react';
import {
  flattenBlocks,
  isVariableRun,
  type Run,
} from '@email-platform/doc-authoring/domain/blocks';
import type { VariableDef } from '@email-platform/doc-authoring/domain/variables';
import { useEditor } from './editor-context';

export function VariablesPanel() {
  const { doc, api, focusedText } = useEditor();
  const [newName, setNewName] = useState('');

  // Occurrence counts drive the derived groups and the usage badges (never stored).
  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    const tally = (runs: readonly Run[]) => {
      for (const run of runs)
        if (isVariableRun(run)) counts.set(run.variable, (counts.get(run.variable) ?? 0) + 1);
    };
    for (const block of flattenBlocks(doc.content)) {
      if (block.type === 'heading' || block.type === 'text') tally(block.runs);
      if (block.type === 'table') for (const row of block.rows) for (const cell of row) tally(cell);
    }
    return counts;
  }, [doc.content]);

  const used = doc.variables.filter((v) => (usage.get(v.name) ?? 0) > 0);
  const unused = doc.variables.filter((v) => (usage.get(v.name) ?? 0) === 0);

  const addVariable = () => {
    const name = newName.trim();
    if (!name || doc.variables.some((v) => v.name === name)) return;
    api.apply((d) => ({ ...d, variables: [...d.variables, { name, label: name }] }));
    setNewName('');
  };

  return (
    <div className="space-y-4">
      <header>
        <h3 className="text-sm font-semibold">Variables</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          A variable fills the same value everywhere it appears. Place the caret in a text block,
          then Insert — or type <code className="rounded bg-muted px-1">{'{{Name}}'}</code>{' '}
          directly.
        </p>
      </header>

      <div className="flex gap-1.5">
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addVariable()}
          placeholder="Client.Company"
          aria-label="New variable name"
          className="h-9 flex-1"
        />
        <Button size="sm" className="h-9" onClick={addVariable} disabled={!newName.trim()}>
          <Plus className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <VariableGroup
        title={`In document (${used.length})`}
        variables={used}
        usage={usage}
        canInsert={focusedText !== null}
      />
      <VariableGroup
        title={`Not used (${unused.length})`}
        variables={unused}
        usage={usage}
        canInsert={focusedText !== null}
        muted
      />
    </div>
  );
}

function VariableGroup({
  title,
  variables,
  usage,
  canInsert,
  muted,
}: {
  title: string;
  variables: VariableDef[];
  usage: Map<string, number>;
  canInsert: boolean;
  muted?: boolean;
}) {
  if (variables.length === 0) return null;
  return (
    <section>
      <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h4>
      <div className="space-y-2">
        {variables.map((v) => (
          <VariableRow
            key={v.name}
            def={v}
            count={usage.get(v.name) ?? 0}
            canInsert={canInsert}
            muted={muted}
          />
        ))}
      </div>
    </section>
  );
}

function VariableRow({
  def,
  count,
  canInsert,
  muted,
}: {
  def: VariableDef;
  count: number;
  canInsert: boolean;
  muted?: boolean;
}) {
  const { doc, api, focusedText } = useEditor();
  const value = doc.variableValues[def.name] ?? '';

  return (
    <div className={cn('space-y-1 rounded-md border border-border p-2', muted && 'opacity-80')}>
      <div className="flex items-center gap-1.5">
        <span className="doc-var truncate text-xs" title={def.name}>
          [{def.name}]
        </span>
        {count > 0 && (
          <span className="rounded-full bg-muted px-1.5 text-[10px] font-medium text-muted-foreground">
            {count}
          </span>
        )}
        <span className="flex-1" />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Insert ${def.name} at the caret`}
          title={canInsert ? 'Insert at caret' : 'Click into a text block first'}
          disabled={!canInsert}
          onClick={() => focusedText?.insertVariable(def.name)}
        >
          <CornerDownLeft className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete variable ${def.name}`}
          className="text-muted-foreground hover:text-destructive"
          onClick={() =>
            api.apply((d) => {
              const { [def.name]: _dropped, ...rest } = d.variableValues;
              return {
                ...d,
                variables: d.variables.filter((x) => x.name !== def.name),
                variableValues: rest,
              };
            })
          }
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      <Input
        value={value}
        onChange={(e) =>
          api.apply(
            (d) => ({ ...d, variableValues: { ...d.variableValues, [def.name]: e.target.value } }),
            `varval:${def.name}`,
          )
        }
        placeholder="Value (fills everywhere on render)"
        className="h-8 text-xs"
      />
    </div>
  );
}
