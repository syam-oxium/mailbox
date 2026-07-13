/**
 * SYS-DAU-001 — Block document model. A document is an ordered list of content blocks. Every
 * helper is pure: block operations return a new array, never mutating the input
 * (docs/adr/doc-authoring-plan.md). The domain is framework-free — no React, no PDF library.
 */

/** Inline run: a styled text span, or a merge-variable placeholder resolved at render time. */
export type Run =
  { text: string; bold?: boolean; italic?: boolean; underline?: boolean } | { variable: string };

export type FieldType = 'signature' | 'initials' | 'text' | 'date' | 'checkbox';

export interface HeadingBlock {
  id: string;
  type: 'heading';
  level: 1 | 2 | 3;
  runs: Run[];
}

export interface TextBlock {
  id: string;
  type: 'text';
  runs: Run[];
}

export interface ImageBlock {
  id: string;
  type: 'image';
  /** Data URL or a stored image id resolved by the ImageStore. */
  src: string;
  alt: string;
  /** Fraction of the content width, 0..1. */
  width: number;
}

/** A table cell is a list of inline runs (single line for v1). */
export type TableCell = Run[];

export interface TableBlock {
  id: string;
  type: 'table';
  header: boolean;
  rows: TableCell[][];
}

export interface DividerBlock {
  id: string;
  type: 'divider';
}

export interface PageBreakBlock {
  id: string;
  type: 'page-break';
}

/** A placed fillable field, assigned to a recipient role and completed by that recipient. */
export interface FieldBlock {
  id: string;
  type: 'field';
  fieldType: FieldType;
  roleId: string;
  label: string;
  required: boolean;
}

export type Block =
  HeadingBlock | TextBlock | ImageBlock | TableBlock | DividerBlock | PageBreakBlock | FieldBlock;

export type BlockType = Block['type'];

export type BlockDocument = Block[];

export const FIELD_TYPES: readonly FieldType[] = [
  'signature',
  'initials',
  'text',
  'date',
  'checkbox',
];

export const BLOCK_TYPES: readonly BlockType[] = [
  'heading',
  'text',
  'image',
  'table',
  'divider',
  'page-break',
  'field',
];

// ── Run helpers ──────────────────────────────────────────────────────────────

export function isVariableRun(run: Run): run is { variable: string } {
  return 'variable' in run;
}

/** Plain text of a run list, with variables shown as `[Name]` (used for previews/search). */
export function runsToPlainText(runs: Run[]): string {
  return runs.map((r) => (isVariableRun(r) ? `[${r.variable}]` : r.text)).join('');
}

export function plainRun(text: string): Run {
  return { text };
}

// ── Pure block operations ────────────────────────────────────────────────────

export function insertBlock(doc: BlockDocument, block: Block, index?: number): BlockDocument {
  const at = index === undefined ? doc.length : Math.max(0, Math.min(index, doc.length));
  return [...doc.slice(0, at), block, ...doc.slice(at)];
}

export function removeBlock(doc: BlockDocument, id: string): BlockDocument {
  return doc.filter((b) => b.id !== id);
}

/** Replace the block with `id`, preserving order. A no-op if the id is absent. */
export function updateBlock(doc: BlockDocument, id: string, next: Block): BlockDocument {
  return doc.map((b) => (b.id === id ? next : b));
}

/** Move the block at `from` to `to` (both clamped). Returns a new array. */
export function moveBlock(doc: BlockDocument, from: number, to: number): BlockDocument {
  if (from < 0 || from >= doc.length) return doc;
  const target = Math.max(0, Math.min(to, doc.length - 1));
  if (target === from) return doc;
  const copy = [...doc];
  const [moved] = copy.splice(from, 1);
  if (!moved) return doc;
  copy.splice(target, 0, moved);
  return copy;
}

export function findBlock(doc: BlockDocument, id: string): Block | undefined {
  return doc.find((b) => b.id === id);
}

/** Fields referencing a role, in document order (used to build the signature envelope). */
export function fieldsForRole(doc: BlockDocument, roleId: string): FieldBlock[] {
  return doc.filter((b): b is FieldBlock => b.type === 'field' && b.roleId === roleId);
}

export function allFields(doc: BlockDocument): FieldBlock[] {
  return doc.filter((b): b is FieldBlock => b.type === 'field');
}

/** Split into pages at every `page-break`. Never returns an empty page list. */
export function paginate(doc: BlockDocument): Block[][] {
  const pages: Block[][] = [[]];
  for (const block of doc) {
    if (block.type === 'page-break') {
      pages.push([]);
    } else {
      pages[pages.length - 1]!.push(block);
    }
  }
  return pages;
}
