import { describe, expect, it } from 'vitest';
import type {
  BlockDocument,
  SectionBlock,
  TextBlock,
} from '@email-platform/doc-authoring/domain/blocks';
import {
  commitDrop,
  duplicateAt,
  findLocation,
  newBlock,
  newField,
  payloadFitsColumn,
  removeAnywhere,
  updateAnywhere,
} from '../app/mail/documents/editor/[id]/block-ops';

const text = (id: string): TextBlock => ({ id, type: 'text', runs: [{ text: id }] });
const section = (id: string, cols: string[][]): SectionBlock => ({
  id,
  type: 'section',
  style: { padding: 8 },
  columns: cols.map((col) => col.map((cid) => text(cid))),
});

describe('factories', () => {
  it('gives choice fields their options up front (they must pass validation immediately)', () => {
    expect(newField('radio', 'r1').options).toEqual(['Option 1', 'Option 2']);
    expect(newField('dropdown', 'r1').options?.length).toBeGreaterThan(0);
    expect(newField('signature', 'r1').options).toBeUndefined();
  });
});

describe('findLocation / updateAnywhere / removeAnywhere', () => {
  const doc: BlockDocument = [text('a'), section('s', [['c1'], ['c2']]), text('b')];

  it('locates top-level blocks and column children', () => {
    expect(findLocation(doc, 'a')).toEqual({ scope: 'top', index: 0 });
    expect(findLocation(doc, 'c2')).toEqual({ scope: 'column', sectionId: 's', col: 1, index: 0 });
    expect(findLocation(doc, 'zzz')).toBeNull();
  });

  it('updates and removes wherever the block lives, immutably', () => {
    const updated = updateAnywhere(doc, 'c1', (b) => ({
      ...(b as TextBlock),
      runs: [{ text: 'X' }],
    }));
    expect(((updated[1] as SectionBlock).columns[0]![0] as TextBlock).runs).toEqual([
      { text: 'X' },
    ]);
    expect(doc[1]).not.toBe(updated[1]);
    const removed = removeAnywhere(doc, 'c1');
    expect((removed[1] as SectionBlock).columns[0]).toEqual([]);
    expect(removeAnywhere(doc, 'a')).toHaveLength(2);
  });
});

describe('commitDrop', () => {
  const doc: BlockDocument = [text('a'), text('b'), section('s', [['c1'], []])];

  it('inserts a fresh palette block at a top index', () => {
    const next = commitDrop(
      doc,
      { kind: 'block', blockType: 'divider' },
      { kind: 'top', index: 1 },
    )!;
    expect(next).toHaveLength(4);
    expect(next[1]!.type).toBe('divider');
  });

  it('moves a top-level block down, adjusting for its own removal', () => {
    const next = commitDrop(doc, { kind: 'move', blockId: 'a' }, { kind: 'top', index: 2 })!;
    expect(next.map((b) => b.id)).toEqual(['b', 'a', 's']);
  });

  it('treats dropping a block onto its own slot as a no-op', () => {
    expect(commitDrop(doc, { kind: 'move', blockId: 'a' }, { kind: 'top', index: 0 })).toBeNull();
    expect(commitDrop(doc, { kind: 'move', blockId: 'a' }, { kind: 'top', index: 1 })).toBeNull();
  });

  it('drops a field into a section column at an index', () => {
    const next = commitDrop(
      doc,
      { kind: 'field', fieldType: 'checkbox', roleId: 'r1' },
      { kind: 'column', sectionId: 's', col: 1, index: 0 },
    )!;
    const s = next[2] as SectionBlock;
    expect(s.columns[1]![0]!.type).toBe('field');
  });

  it('moves a column child out to the top level', () => {
    const next = commitDrop(doc, { kind: 'move', blockId: 'c1' }, { kind: 'top', index: 0 })!;
    expect(next[0]!.id).toBe('c1');
    expect((next[3] as SectionBlock).columns[0]).toEqual([]);
  });

  it('creates side-by-side columns from a side drop', () => {
    const next = commitDrop(
      doc,
      { kind: 'move', blockId: 'b' },
      { kind: 'side', blockId: 'a', side: 'right' },
    )!;
    const wrapped = next[0] as SectionBlock;
    expect(wrapped.type).toBe('section');
    expect(wrapped.columns[0]![0]!.id).toBe('a');
    expect(wrapped.columns[1]![0]!.id).toBe('b');
  });

  it('refuses sections inside columns and side-drops on sections', () => {
    expect(
      commitDrop(
        doc,
        { kind: 'block', blockType: 'section' },
        { kind: 'column', sectionId: 's', col: 0, index: 0 },
      ),
    ).toBeNull();
    expect(
      commitDrop(doc, { kind: 'move', blockId: 's' }, { kind: 'side', blockId: 'a', side: 'left' }),
    ).toBeNull();
    expect(
      commitDrop(
        doc,
        { kind: 'block', blockType: 'text' },
        { kind: 'side', blockId: 's', side: 'left' },
      ),
    ).toBeNull();
    expect(payloadFitsColumn(doc, { kind: 'move', blockId: 's' })).toBe(false);
    expect(payloadFitsColumn(doc, { kind: 'field', fieldType: 'date', roleId: 'r' })).toBe(true);
  });

  it('moves within one column without drifting', () => {
    const two = section('s2', [['x', 'y', 'z']]);
    const next = commitDrop(
      [two],
      { kind: 'move', blockId: 'x' },
      { kind: 'column', sectionId: 's2', col: 0, index: 3 },
    )!;
    expect((next[0] as SectionBlock).columns[0]!.map((c) => c.id)).toEqual(['y', 'z', 'x']);
  });
});

describe('duplicateAt', () => {
  it('duplicates with fresh ids right after the original', () => {
    const doc: BlockDocument = [section('s', [['c1']])];
    const next = duplicateAt(doc, 's');
    expect(next).toHaveLength(2);
    expect(next[1]!.type).toBe('section');
    expect(next[1]!.id).not.toBe('s');
    expect((next[1] as SectionBlock).columns[0]![0]!.id).not.toBe('c1');
    const inner = duplicateAt(next, 'c1');
    expect((inner[0] as SectionBlock).columns[0]).toHaveLength(2);
  });

  it('is a no-op for unknown ids', () => {
    const doc: BlockDocument = [text('a')];
    expect(duplicateAt(doc, 'nope')).toBe(doc);
  });
});
