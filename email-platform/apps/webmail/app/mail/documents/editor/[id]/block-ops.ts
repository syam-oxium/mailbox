/**
 * Pure editor operations over the block document: fresh-block factories, drag payload / drop
 * target shapes, and the single `commitDrop` that turns a drop into a new content array via the
 * domain's immutable ops. No React, no DOM — unit-testable.
 */

import {
  cloneBlockWithNewIds,
  insertBlock,
  isSectionChildType,
  sectionInsertChild,
  sectionRemoveChild,
  wrapIntoColumns,
  type Block,
  type BlockDocument,
  type FieldBlock,
  type FieldType,
  type SectionBlock,
  type SectionChild,
} from '@email-platform/doc-authoring/domain/blocks';

export type PaletteBlockType =
  | 'text'
  | 'heading'
  | 'image'
  | 'table'
  | 'divider'
  | 'page-break'
  | 'section';

export const FIELD_LABEL: Record<FieldType, string> = {
  text: 'Text field',
  signature: 'Signature',
  initials: 'Initials',
  date: 'Date',
  checkbox: 'Checkbox',
  radio: 'Radio buttons',
  dropdown: 'Dropdown',
};

export function fieldTypeLabel(t: FieldType): string {
  return FIELD_LABEL[t];
}

export function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** Factory for a fresh block of the given palette kind. */
export function newBlock(kind: PaletteBlockType): Block {
  switch (kind) {
    case 'heading':
      return { id: uid('b'), type: 'heading', level: 2, runs: [] };
    case 'text':
      return { id: uid('b'), type: 'text', runs: [] };
    case 'image':
      return { id: uid('b'), type: 'image', src: '', alt: '', width: 1 };
    case 'table':
      return {
        id: uid('b'),
        type: 'table',
        header: true,
        rows: [
          [[{ text: 'Item' }], [{ text: 'Price' }]],
          [[{ text: '' }], [{ text: '' }]],
        ],
      };
    case 'divider':
      return { id: uid('b'), type: 'divider' };
    case 'page-break':
      return { id: uid('b'), type: 'page-break' };
    case 'section':
      return {
        id: uid('b'),
        type: 'section',
        style: { backgroundColor: '#eef2ff', padding: 16 },
        columns: [[]],
      };
  }
}

/** Factory for a fresh fillable field assigned to `roleId`. */
export function newField(fieldType: FieldType, roleId: string): FieldBlock {
  const base: FieldBlock = {
    id: uid('b'),
    type: 'field',
    fieldType,
    roleId,
    label: FIELD_LABEL[fieldType],
    required: true,
  };
  if (fieldType === 'radio') return { ...base, options: ['Option 1', 'Option 2'] };
  if (fieldType === 'dropdown')
    return { ...base, options: ['Option 1', 'Option 2'], placeholder: 'Select an option' };
  return base;
}

// ── Drag & drop model ────────────────────────────────────────────────────────

export type DragPayload =
  | { kind: 'block'; blockType: PaletteBlockType }
  | { kind: 'field'; fieldType: FieldType; roleId: string }
  | { kind: 'move'; blockId: string };

export type DropTarget =
  | { kind: 'top'; index: number }
  | { kind: 'side'; blockId: string; side: 'left' | 'right' }
  | { kind: 'column'; sectionId: string; col: number; index: number };

export type BlockLocation =
  | { scope: 'top'; index: number }
  | { scope: 'column'; sectionId: string; col: number; index: number };

export function findLocation(content: BlockDocument, id: string): BlockLocation | null {
  for (let i = 0; i < content.length; i++) {
    const block = content[i]!;
    if (block.id === id) return { scope: 'top', index: i };
    if (block.type === 'section') {
      for (let c = 0; c < block.columns.length; c++) {
        const index = block.columns[c]!.findIndex((child) => child.id === id);
        if (index >= 0) return { scope: 'column', sectionId: block.id, col: c, index };
      }
    }
  }
  return null;
}

export function blockAt(content: BlockDocument, location: BlockLocation): Block | null {
  if (location.scope === 'top') return content[location.index] ?? null;
  const section = content.find(
    (b): b is SectionBlock => b.type === 'section' && b.id === location.sectionId,
  );
  return section?.columns[location.col]?.[location.index] ?? null;
}

/** The block a payload would insert (fresh for palette drags, the moved block for moves). */
function payloadBlock(content: BlockDocument, payload: DragPayload): Block | null {
  switch (payload.kind) {
    case 'block':
      return newBlock(payload.blockType);
    case 'field':
      return newField(payload.fieldType, payload.roleId);
    case 'move': {
      const location = findLocation(content, payload.blockId);
      return location ? blockAt(content, location) : null;
    }
  }
}

/** Whether the payload's block may land inside a section column / a side-by-side pairing. */
export function payloadFitsColumn(content: BlockDocument, payload: DragPayload): boolean {
  const block = payloadBlock(content, payload);
  return block !== null && isSectionChildType(block.type);
}

/** Remove the moved block from wherever it lives; returns the removed block + the new content. */
function extract(
  content: BlockDocument,
  blockId: string,
): { content: BlockDocument; block: Block; origin: BlockLocation } | null {
  const origin = findLocation(content, blockId);
  if (!origin) return null;
  const block = blockAt(content, origin);
  if (!block) return null;
  if (origin.scope === 'top')
    return { content: content.filter((b) => b.id !== blockId), block, origin };
  return {
    content: content.map((b) =>
      b.type === 'section' && b.id === origin.sectionId ? sectionRemoveChild(b, blockId) : b,
    ),
    block,
    origin,
  };
}

/**
 * Turn a drop into the next content array. Returns null when the drop is invalid (unknown moved
 * block, a section dropped into a column, a side-drop on a non-leaf, or a no-op move).
 */
export function commitDrop(
  content: BlockDocument,
  payload: DragPayload,
  target: DropTarget,
): BlockDocument | null {
  // Resolve the inserted block + the content with the moved block already extracted.
  let working = content;
  let inserted: Block;
  let origin: BlockLocation | null = null;
  if (payload.kind === 'move') {
    const extracted = extract(content, payload.blockId);
    if (!extracted) return null;
    working = extracted.content;
    inserted = extracted.block;
    origin = extracted.origin;
  } else {
    const fresh = payloadBlock(content, payload);
    if (!fresh) return null;
    inserted = fresh;
  }

  switch (target.kind) {
    case 'top': {
      let at = target.index;
      // Removing an earlier top-level block shifts the insertion point left by one.
      if (origin?.scope === 'top' && origin.index < at) at -= 1;
      if (origin?.scope === 'top' && origin.index === at) return null; // dropped onto itself
      return insertBlock(working, inserted, at);
    }
    case 'column': {
      if (!isSectionChildType(inserted.type)) return null;
      if (payload.kind === 'move' && payload.blockId === target.sectionId) return null;
      const section = working.find(
        (b): b is SectionBlock => b.type === 'section' && b.id === target.sectionId,
      );
      if (!section || !section.columns[target.col]) return null;
      let at = target.index;
      if (
        origin?.scope === 'column' &&
        origin.sectionId === target.sectionId &&
        origin.col === target.col &&
        origin.index < at
      )
        at -= 1;
      return working.map((b) =>
        b.id === target.sectionId
          ? sectionInsertChild(section, target.col, inserted as SectionChild, at)
          : b,
      );
    }
    case 'side': {
      if (payload.kind === 'move' && payload.blockId === target.blockId) return null;
      if (!isSectionChildType(inserted.type)) return null;
      const next = wrapIntoColumns(
        working,
        target.blockId,
        inserted as SectionChild,
        target.side,
        uid('b'),
      );
      return next === working ? null : next;
    }
  }
}

/** Duplicate a block in place (right after the original), section children re-minted. */
export function duplicateAt(content: BlockDocument, id: string): BlockDocument {
  const location = findLocation(content, id);
  if (!location) return content;
  const block = blockAt(content, location);
  if (!block) return content;
  const copy = cloneBlockWithNewIds(block, () => uid('b'));
  if (location.scope === 'top') return insertBlock(content, copy, location.index + 1);
  return content.map((b) =>
    b.type === 'section' && b.id === location.sectionId
      ? sectionInsertChild(b, location.col, copy as SectionChild, location.index + 1)
      : b,
  );
}

/** Remove a block wherever it lives (top level or inside a section column). */
export function removeAnywhere(content: BlockDocument, id: string): BlockDocument {
  const location = findLocation(content, id);
  if (!location) return content;
  if (location.scope === 'top') return content.filter((b) => b.id !== id);
  return content.map((b) =>
    b.type === 'section' && b.id === location.sectionId ? sectionRemoveChild(b, id) : b,
  );
}

/** Update a block wherever it lives. The updater sees the CURRENT block (no stale snapshots). */
export function updateAnywhere(
  content: BlockDocument,
  id: string,
  updater: (block: Block) => Block,
): BlockDocument {
  return content.map((b) => {
    if (b.id === id) return updater(b);
    if (b.type === 'section') {
      let touched = false;
      const columns = b.columns.map((col) =>
        col.map((child) => {
          if (child.id !== id) return child;
          touched = true;
          return updater(child) as SectionChild;
        }),
      );
      if (touched) return { ...b, columns };
    }
    return b;
  });
}

/** Find a block by id anywhere in the document. */
export function findAnywhere(content: BlockDocument, id: string): Block | null {
  const location = findLocation(content, id);
  return location ? blockAt(content, location) : null;
}
