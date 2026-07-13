import { describe, expect, it } from 'vitest';
import {
  allFields,
  fieldsForRole,
  insertBlock,
  moveBlock,
  paginate,
  removeBlock,
  runsToPlainText,
  updateBlock,
  type Block,
  type BlockDocument,
} from '../../src/index';
import {
  parseEditableText,
  referencedVariables,
  runsToEditableText,
  substituteRuns,
} from '../../src/index';

const text = (id: string, value: string): Block => ({ id, type: 'text', runs: [{ text: value }] });

describe('block operations (pure)', () => {
  it('inserts at an index and appends by default, never mutating', () => {
    const doc: BlockDocument = [text('a', 'A'), text('c', 'C')];
    const withB = insertBlock(doc, text('b', 'B'), 1);
    expect(withB.map((b) => b.id)).toEqual(['a', 'b', 'c']);
    expect(insertBlock(doc, text('d', 'D')).map((b) => b.id)).toEqual(['a', 'c', 'd']);
    expect(doc.map((b) => b.id)).toEqual(['a', 'c']); // original untouched
  });

  it('removes and updates by id', () => {
    const doc: BlockDocument = [text('a', 'A'), text('b', 'B')];
    expect(removeBlock(doc, 'a').map((b) => b.id)).toEqual(['b']);
    const updated = updateBlock(doc, 'b', text('b', 'B2'));
    const b1 = updated[1]!;
    expect(b1.type === 'text' ? runsToPlainText(b1.runs) : '').toBe('B2');
    expect(doc).toHaveLength(2); // unchanged
  });

  it('moves blocks with clamping', () => {
    const doc: BlockDocument = [text('a', 'A'), text('b', 'B'), text('c', 'C')];
    expect(moveBlock(doc, 0, 2).map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(moveBlock(doc, 2, 0).map((b) => b.id)).toEqual(['c', 'a', 'b']);
    expect(moveBlock(doc, 0, 99).map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(moveBlock(doc, 5, 0)).toBe(doc); // out of range → same ref
  });

  it('paginates at page-breaks and never yields zero pages', () => {
    const doc: BlockDocument = [text('a', 'A'), { id: 'pb', type: 'page-break' }, text('b', 'B')];
    const pages = paginate(doc);
    expect(pages).toHaveLength(2);
    expect(pages[0]!.map((b) => b.id)).toEqual(['a']);
    expect(pages[1]!.map((b) => b.id)).toEqual(['b']);
    expect(paginate([])).toEqual([[]]);
  });

  it('collects fields by role and overall', () => {
    const doc: BlockDocument = [
      {
        id: 'f1',
        type: 'field',
        fieldType: 'signature',
        roleId: 'r1',
        label: 'Sign',
        required: true,
      },
      { id: 'f2', type: 'field', fieldType: 'date', roleId: 'r2', label: 'Date', required: false },
      { id: 'f3', type: 'field', fieldType: 'text', roleId: 'r1', label: 'Name', required: false },
    ];
    expect(fieldsForRole(doc, 'r1').map((f) => f.id)).toEqual(['f1', 'f3']);
    expect(allFields(doc)).toHaveLength(3);
  });
});

describe('variables (pure)', () => {
  it('substitutes bound values, falls back to sample then [name]', () => {
    const runs = [
      { text: 'Hi ' },
      { variable: 'Client.First' },
      { text: ' at ' },
      { variable: 'Client.Co' },
    ];
    const defs = [{ name: 'Client.Co', label: 'Company', sample: 'Acme' }];
    const out = substituteRuns(runs, { 'Client.First': 'Sam' }, defs);
    expect(runsToPlainText(out)).toBe('Hi Sam at Acme');
    // no value, no sample → bracketed name
    expect(runsToPlainText(substituteRuns([{ variable: 'X' }], {}, []))).toBe('[X]');
  });

  it('round-trips runs ↔ editable {{token}} text', () => {
    const runs = [{ text: 'Dear ' }, { variable: 'Client.First' }, { text: ', welcome.' }];
    const editable = runsToEditableText(runs);
    expect(editable).toBe('Dear {{Client.First}}, welcome.');
    expect(parseEditableText(editable)).toEqual(runs);
    // tolerant of inner whitespace, and plain text with no tokens
    expect(parseEditableText('Hi {{ A }}')).toEqual([{ text: 'Hi ' }, { variable: 'A' }]);
    expect(parseEditableText('no tokens')).toEqual([{ text: 'no tokens' }]);
  });

  it('lists referenced variables across text, headings and tables in first-seen order', () => {
    const doc: BlockDocument = [
      { id: 'h', type: 'heading', level: 1, runs: [{ variable: 'A' }] },
      { id: 't', type: 'text', runs: [{ text: 'x' }, { variable: 'B' }, { variable: 'A' }] },
      {
        id: 'tbl',
        type: 'table',
        header: false,
        rows: [[[{ variable: 'C' }]]],
      },
    ];
    expect(referencedVariables(doc)).toEqual(['A', 'B', 'C']);
  });
});
