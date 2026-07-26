/**
 * SYS-DAU-002 — Merge variables. A document declares named variables; text runs may reference one
 * via `{ variable: name }`. Substitution resolves those runs to plain text at render time. Pure.
 */

import { flattenBlocks, isVariableRun, type BlockDocument, type Run } from './blocks';

export interface VariableDef {
  /** Dotted name, e.g. `Client.Company`. Unique within a document. */
  name: string;
  label: string;
  /** Shown in the editor / used when no value is bound. */
  sample?: string;
}

export type VariableValues = Record<string, string>;

/** Resolve a single variable to display text: bound value → sample → `[name]`. */
export function resolveVariable(name: string, values: VariableValues, defs: VariableDef[]): string {
  const bound = values[name];
  if (bound !== undefined && bound !== '') return bound;
  const def = defs.find((d) => d.name === name);
  if (def?.sample) return def.sample;
  return `[${name}]`;
}

/** Immutable — collapse variable runs to plain text runs, preserving marks-free spans. */
export function substituteRuns(runs: Run[], values: VariableValues, defs: VariableDef[]): Run[] {
  return runs.map((run) =>
    isVariableRun(run) ? { text: resolveVariable(run.variable, values, defs) } : run,
  );
}

/**
 * Editor round-trip: the textarea representation of a run list uses `{{name}}` for variables. These
 * two helpers convert between runs and that editable text so the block editor can use a plain
 * textarea (robust) while the model keeps structured variable runs. Marks are not represented in
 * this textarea form (v1 editor produces text + variable runs only).
 */
const VARIABLE_TOKEN = /\{\{\s*([^{}]+?)\s*\}\}/g;

export function runsToEditableText(runs: Run[]): string {
  return runs.map((r) => (isVariableRun(r) ? `{{${r.variable}}}` : r.text)).join('');
}

export function parseEditableText(text: string): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const match of text.matchAll(VARIABLE_TOKEN)) {
    const start = match.index ?? 0;
    if (start > last) runs.push({ text: text.slice(last, start) });
    runs.push({ variable: match[1]!.trim() });
    last = start + match[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs;
}

/** Every variable name actually referenced by the document's runs (deduped, in first-seen order). */
export function referencedVariables(doc: BlockDocument): string[] {
  const seen = new Set<string>();
  const visitRuns = (runs: Run[]): void => {
    for (const run of runs) if (isVariableRun(run)) seen.add(run.variable);
  };
  // flattenBlocks expands section columns, so container content is scanned too.
  for (const block of flattenBlocks(doc)) {
    if (block.type === 'heading' || block.type === 'text') visitRuns(block.runs);
    if (block.type === 'table')
      for (const row of block.rows) for (const cell of row) visitRuns(cell);
  }
  return [...seen];
}
