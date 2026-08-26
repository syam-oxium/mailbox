/**
 * SYS-DAU-001 — Block document model. A document is an ordered list of content blocks. Every
 * helper is pure: block operations return a new array, never mutating the input
 * (docs/adr/doc-authoring-plan.md). The domain is framework-free — no React, no PDF library.
 */

import { ValidationError } from '@email-platform/domain-core/errors';

/** Inline run: a styled text span, or a merge-variable placeholder resolved at render time. */
export type Run =
  { text: string; bold?: boolean; italic?: boolean; underline?: boolean } | { variable: string };

export type FieldType =
  | 'signature'
  | 'initials'
  | 'text'
  | 'date'
  | 'checkbox'
  | 'dropdown'
  | 'radio';

/** Field types whose value is a choice among `options` (options are mandatory for these). */
export const CHOICE_FIELD_TYPES: readonly FieldType[] = ['dropdown', 'radio'];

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
  /** Choice values for `dropdown`/`radio` fields (mandatory there, absent elsewhere). */
  options?: string[];
  /** Ghost text shown in the empty field (text/dropdown). */
  placeholder?: string;
}

/** Visual treatment of a section container (the editor's "coloured div"). */
export interface SectionStyle {
  /** Hex fill like `#eef2ff`; omit for a transparent container. */
  backgroundColor?: string;
  /** Hex border colour; omit for no border. */
  borderColor?: string;
  /** Inner padding in PDF points (the editor scales it visually). */
  padding: number;
}

/**
 * Blocks a section column may contain: leaf blocks only. Sections cannot nest (keeps the editor,
 * renderer and measurement single-level) and page breaks cannot split a container.
 */
export type SectionChild =
  HeadingBlock | TextBlock | ImageBlock | TableBlock | DividerBlock | FieldBlock;

/**
 * A styled container laying its children out in 1–3 side-by-side columns — one block type covers
 * both asks: a single-column section is a "div" with a background; 2–3 columns is a horizontal
 * layout. Children live in `columns[i]` in top-to-bottom order.
 */
export interface SectionBlock {
  id: string;
  type: 'section';
  style: SectionStyle;
  columns: SectionChild[][];
}

export type Block =
  | HeadingBlock
  | TextBlock
  | ImageBlock
  | TableBlock
  | DividerBlock
  | PageBreakBlock
  | FieldBlock
  | SectionBlock;

export type BlockType = Block['type'];

export type BlockDocument = Block[];

export const FIELD_TYPES: readonly FieldType[] = [
  'signature',
  'initials',
  'text',
  'date',
  'checkbox',
  'dropdown',
  'radio',
];

export const BLOCK_TYPES: readonly BlockType[] = [
  'heading',
  'text',
  'image',
  'table',
  'divider',
  'page-break',
  'field',
  'section',
];

export const MAX_SECTION_COLUMNS = 3;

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

/**
 * Document order with section children expanded in place (section first, then its columns
 * left-to-right). The single walker behind field/variable collection and previews, so a block
 * inside a coloured container behaves exactly like one at the top level.
 */
export function flattenBlocks(doc: BlockDocument): Block[] {
  const out: Block[] = [];
  for (const block of doc) {
    out.push(block);
    if (block.type === 'section') for (const column of block.columns) out.push(...column);
  }
  return out;
}

/** Fields referencing a role, in document order (used to build the signature envelope). */
export function fieldsForRole(doc: BlockDocument, roleId: string): FieldBlock[] {
  return allFields(doc).filter((f) => f.roleId === roleId);
}

export function allFields(doc: BlockDocument): FieldBlock[] {
  return flattenBlocks(doc).filter((b): b is FieldBlock => b.type === 'field');
}

// ── Pure section operations (the editor's nested block manipulation) ─────────

/** Insert a child into column `column` (appends by default). Out-of-range column → same section. */
export function sectionInsertChild(
  section: SectionBlock,
  column: number,
  child: SectionChild,
  index?: number,
): SectionBlock {
  const target = section.columns[column];
  if (!target) return section;
  const at = index === undefined ? target.length : Math.max(0, Math.min(index, target.length));
  return {
    ...section,
    columns: section.columns.map((col, i) =>
      i === column ? [...col.slice(0, at), child, ...col.slice(at)] : col,
    ),
  };
}

export function sectionRemoveChild(section: SectionBlock, childId: string): SectionBlock {
  return {
    ...section,
    columns: section.columns.map((col) => col.filter((b) => b.id !== childId)),
  };
}

/** Replace the child with `childId` wherever it lives. A no-op if the id is absent. */
export function sectionUpdateChild(
  section: SectionBlock,
  childId: string,
  next: SectionChild,
): SectionBlock {
  return {
    ...section,
    columns: section.columns.map((col) => col.map((b) => (b.id === childId ? next : b))),
  };
}

/** Move a child up/down within its own column. Boundary moves return the same reference. */
export function sectionMoveChild(
  section: SectionBlock,
  childId: string,
  dir: -1 | 1,
): SectionBlock {
  for (let c = 0; c < section.columns.length; c++) {
    const col = section.columns[c]!;
    const from = col.findIndex((b) => b.id === childId);
    if (from < 0) continue;
    const to = from + dir;
    if (to < 0 || to >= col.length) return section;
    const copy = [...col];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved!);
    return { ...section, columns: section.columns.map((x, i) => (i === c ? copy : x)) };
  }
  return section;
}

/**
 * Resize to `count` columns (clamped to 1..MAX_SECTION_COLUMNS). Growing appends empty columns;
 * shrinking merges the dropped columns' children into the last kept column — content is never lost.
 */
export function sectionSetColumns(section: SectionBlock, count: number): SectionBlock {
  const n = Math.max(1, Math.min(count, MAX_SECTION_COLUMNS));
  if (n === section.columns.length) return section;
  if (n > section.columns.length) {
    const added = Array.from({ length: n - section.columns.length }, (): SectionChild[] => []);
    return { ...section, columns: [...section.columns, ...added] };
  }
  const kept = section.columns.slice(0, n).map((col) => [...col]);
  const overflow = section.columns.slice(n).flat();
  kept[n - 1] = [...kept[n - 1]!, ...overflow];
  return { ...section, columns: kept };
}

/**
 * Replace the runs of the heading/text block with `id`, wherever it lives (top level or inside a
 * section column). Only the runs change — every other property is read from the CURRENT block, so
 * a caller holding just an id can never write back a stale snapshot of the rest of the document.
 * Unknown id (or a non-run block) → the same document reference.
 */
export function updateRunsById(doc: BlockDocument, id: string, runs: Run[]): BlockDocument {
  let changed = false;
  const next = doc.map((block) => {
    if (block.id === id && (block.type === 'heading' || block.type === 'text')) {
      changed = true;
      return { ...block, runs };
    }
    if (block.type === 'section') {
      let sectionChanged = false;
      const columns = block.columns.map((col) =>
        col.map((child) => {
          if (child.id === id && (child.type === 'heading' || child.type === 'text')) {
            sectionChanged = true;
            return { ...child, runs };
          }
          return child;
        }),
      );
      if (sectionChanged) {
        changed = true;
        return { ...block, columns };
      }
    }
    return block;
  });
  return changed ? next : doc;
}

/**
 * Deep copy of a block with every id re-minted (section children included) — the "duplicate"
 * editor action. `nextId` is injected so the domain stays free of crypto/uuid concerns.
 */
export function cloneBlockWithNewIds(block: Block, nextId: () => string): Block {
  if (block.type === 'section') {
    return {
      ...block,
      id: nextId(),
      style: { ...block.style },
      columns: block.columns.map((col) => col.map((c) => ({ ...c, id: nextId() }) as SectionChild)),
    };
  }
  return { ...block, id: nextId() };
}

/** Block types that may live inside a section column (mirrors `SectionChild`). */
export function isSectionChildType(type: BlockType): boolean {
  return type !== 'section' && type !== 'page-break';
}

/**
 * The "drop at a block's side" gesture: replace the top-level leaf `targetId` with a transparent
 * two-column section holding the target and the dropped block side by side. `side` says which
 * column the dropped block takes. No-op (same reference) when the target is absent or not a leaf.
 */
export function wrapIntoColumns(
  doc: BlockDocument,
  targetId: string,
  dropped: SectionChild,
  side: 'left' | 'right',
  sectionId: string,
): BlockDocument {
  const index = doc.findIndex((b) => b.id === targetId);
  const target = doc[index];
  if (!target || !isSectionChildType(target.type)) return doc;
  const targetChild = target as SectionChild;
  const columns: SectionChild[][] =
    side === 'left' ? [[dropped], [targetChild]] : [[targetChild], [dropped]];
  const section: SectionBlock = { id: sectionId, type: 'section', style: { padding: 0 }, columns };
  return doc.map((b, i) => (i === index ? section : b));
}

// ── Runtime boundary validation ──────────────────────────────────────────────

/** Bounds that keep a hostile payload from becoming an unrenderable or DoS-scale document. */
export const MAX_BLOCKS = 1000;
export const MAX_SECTION_PADDING = 48;
export const MAX_FIELD_OPTIONS = 20;
const MAX_TABLE_ROWS = 200;
const MAX_TABLE_COLS = 20;
const MAX_COLUMN_CHILDREN = 200;
const MAX_TEXT_LENGTH = 20_000;
const MAX_IMAGE_SRC_LENGTH = 4_000_000; // data-URL images
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function fail(path: string, reason: string): never {
  throw new ValidationError(`invalid document content at ${path}: ${reason}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkRuns(value: unknown, path: string): void {
  if (!Array.isArray(value)) fail(path, 'runs must be an array');
  value.forEach((run, i) => {
    if (!isRecord(run)) fail(`${path}[${i}]`, 'run must be an object');
    if ('variable' in run) {
      if (typeof run.variable !== 'string' || run.variable.length > 200)
        fail(`${path}[${i}]`, 'bad variable run');
      return;
    }
    if (typeof run.text !== 'string' || run.text.length > MAX_TEXT_LENGTH)
      fail(`${path}[${i}]`, 'bad text run');
  });
}

function checkColor(value: unknown, path: string): void {
  if (value === undefined) return;
  if (typeof value !== 'string' || !HEX_COLOR.test(value))
    fail(path, 'colour must be a #rrggbb hex string');
}

function checkBlock(value: unknown, path: string, insideSection: boolean): void {
  if (!isRecord(value)) fail(path, 'block must be an object');
  if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 128)
    fail(path, 'block id must be a short string');
  switch (value.type) {
    case 'heading':
      if (value.level !== 1 && value.level !== 2 && value.level !== 3)
        fail(path, 'heading level must be 1..3');
      checkRuns(value.runs, `${path}.runs`);
      return;
    case 'text':
      checkRuns(value.runs, `${path}.runs`);
      return;
    case 'image':
      if (typeof value.src !== 'string' || value.src.length > MAX_IMAGE_SRC_LENGTH)
        fail(path, 'bad image src');
      if (typeof value.alt !== 'string') fail(path, 'image alt must be a string');
      if (typeof value.width !== 'number' || !Number.isFinite(value.width))
        fail(path, 'image width must be a number');
      if (value.width <= 0 || value.width > 1) fail(path, 'image width must be in (0, 1]');
      return;
    case 'table': {
      if (typeof value.header !== 'boolean') fail(path, 'table header must be a boolean');
      if (!Array.isArray(value.rows) || value.rows.length > MAX_TABLE_ROWS)
        fail(path, `table rows must be an array of at most ${MAX_TABLE_ROWS}`);
      value.rows.forEach((row, r) => {
        if (!Array.isArray(row) || row.length > MAX_TABLE_COLS)
          fail(`${path}.rows[${r}]`, `row must be an array of at most ${MAX_TABLE_COLS} cells`);
        row.forEach((cell, c) => checkRuns(cell, `${path}.rows[${r}][${c}]`));
      });
      return;
    }
    case 'divider':
      return;
    case 'page-break':
      if (insideSection) fail(path, 'a page break cannot live inside a section');
      return;
    case 'field': {
      if (!FIELD_TYPES.includes(value.fieldType as FieldType)) fail(path, 'unknown field type');
      if (typeof value.roleId !== 'string' || value.roleId.length > 128)
        fail(path, 'bad field roleId');
      if (typeof value.label !== 'string' || value.label.length > 300)
        fail(path, 'bad field label');
      if (typeof value.required !== 'boolean') fail(path, 'field required must be a boolean');
      const isChoice = CHOICE_FIELD_TYPES.includes(value.fieldType as FieldType);
      if (value.options !== undefined) {
        if (!isChoice) fail(path, 'options are only valid on dropdown/radio fields');
        if (
          !Array.isArray(value.options) ||
          value.options.length === 0 ||
          value.options.length > MAX_FIELD_OPTIONS
        )
          fail(path, `field options must be a non-empty array of at most ${MAX_FIELD_OPTIONS}`);
        value.options.forEach((opt, i) => {
          if (typeof opt !== 'string' || opt.length === 0 || opt.length > 120)
            fail(`${path}.options[${i}]`, 'option must be a short non-empty string');
        });
      } else if (isChoice) {
        fail(path, 'dropdown/radio fields need at least one option');
      }
      if (
        value.placeholder !== undefined &&
        (typeof value.placeholder !== 'string' || value.placeholder.length > 200)
      )
        fail(path, 'bad field placeholder');
      return;
    }
    case 'section': {
      if (insideSection) fail(path, 'sections cannot nest');
      if (!isRecord(value.style)) fail(path, 'section style must be an object');
      const padding = value.style.padding;
      if (
        typeof padding !== 'number' ||
        !Number.isFinite(padding) ||
        padding < 0 ||
        padding > MAX_SECTION_PADDING
      )
        fail(path, `section padding must be a number in 0..${MAX_SECTION_PADDING}`);
      checkColor(value.style.backgroundColor, `${path}.style.backgroundColor`);
      checkColor(value.style.borderColor, `${path}.style.borderColor`);
      if (
        !Array.isArray(value.columns) ||
        value.columns.length === 0 ||
        value.columns.length > MAX_SECTION_COLUMNS
      )
        fail(path, `section must have 1..${MAX_SECTION_COLUMNS} columns`);
      value.columns.forEach((col, c) => {
        if (!Array.isArray(col) || col.length > MAX_COLUMN_CHILDREN)
          fail(`${path}.columns[${c}]`, 'column must be an array of blocks');
        col.forEach((child, i) => checkBlock(child, `${path}.columns[${c}][${i}]`, true));
      });
      return;
    }
    default:
      fail(path, `unknown block type ${JSON.stringify(value.type)}`);
  }
}

/**
 * Runtime shape check for client-supplied content (TypeScript types don't exist at runtime).
 * Rejects what the type system can't: nested sections (whose fields would render in the PDF but
 * be invisible to the signature envelope), page breaks inside containers, unbounded column/table
 * fan-outs, hostile style values. Throws ValidationError; returns the (unchanged) document.
 */
export function assertBlockDocument(doc: BlockDocument): BlockDocument {
  if (!Array.isArray(doc)) fail('$', 'content must be an array of blocks');
  if (doc.length > MAX_BLOCKS) fail('$', `content must have at most ${MAX_BLOCKS} blocks`);
  doc.forEach((block, i) => checkBlock(block, `$[${i}]`, false));
  return doc;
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
