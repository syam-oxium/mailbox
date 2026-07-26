import { describe, expect, it } from 'vitest';
import {
  allFields,
  assertBlockDocument,
  fieldsForRole,
  flattenBlocks,
  insertBlock,
  moveBlock,
  paginate,
  removeBlock,
  runsToPlainText,
  sectionInsertChild,
  sectionMoveChild,
  sectionRemoveChild,
  sectionSetColumns,
  sectionUpdateChild,
  updateBlock,
  updateRunsById,
  type Block,
  type BlockDocument,
  type SectionBlock,
  type SectionChild,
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

const field = (id: string, roleId: string): SectionChild => ({
  id,
  type: 'field',
  fieldType: 'signature',
  roleId,
  label: 'Sign',
  required: true,
});

const section = (id: string, columns: SectionChild[][]): SectionBlock => ({
  id,
  type: 'section',
  style: { padding: 12 },
  columns,
});

describe('section blocks (pure)', () => {
  it('inserts a child into a column, appending by default, never mutating', () => {
    const s = section('s', [[text('a', 'A') as SectionChild], []]);
    const next = sectionInsertChild(s, 1, text('b', 'B') as SectionChild);
    expect(next.columns[1]!.map((b) => b.id)).toEqual(['b']);
    const atStart = sectionInsertChild(s, 0, text('z', 'Z') as SectionChild, 0);
    expect(atStart.columns[0]!.map((b) => b.id)).toEqual(['z', 'a']);
    expect(s.columns[0]).toHaveLength(1); // original untouched
    expect(s.columns[1]).toHaveLength(0);
    // out-of-range column → same section
    expect(sectionInsertChild(s, 9, text('x', 'X') as SectionChild)).toBe(s);
  });

  it('updates, removes and reorders children by id across columns', () => {
    const s = section('s', [
      [text('a', 'A') as SectionChild, text('b', 'B') as SectionChild],
      [text('c', 'C') as SectionChild],
    ]);
    const updated = sectionUpdateChild(s, 'c', text('c', 'C2') as SectionChild);
    const c = updated.columns[1]![0]!;
    expect(c.type === 'text' ? runsToPlainText(c.runs) : '').toBe('C2');

    const removed = sectionRemoveChild(s, 'a');
    expect(removed.columns[0]!.map((b) => b.id)).toEqual(['b']);
    expect(removed.columns[1]!.map((b) => b.id)).toEqual(['c']);

    const moved = sectionMoveChild(s, 'b', -1);
    expect(moved.columns[0]!.map((b) => b.id)).toEqual(['b', 'a']);
    // moving at a boundary is a no-op, same reference
    expect(sectionMoveChild(s, 'a', -1)).toBe(s);
    expect(sectionMoveChild(s, 'c', 1)).toBe(s);
  });

  it('grows with empty columns and merges children when shrinking, clamped to 1..3', () => {
    const s = section('s', [
      [text('a', 'A') as SectionChild],
      [text('b', 'B') as SectionChild],
      [text('c', 'C') as SectionChild],
    ]);
    const two = sectionSetColumns(s, 2);
    expect(two.columns).toHaveLength(2);
    // dropped column's children merge into the last kept column — content is never lost
    expect(two.columns[1]!.map((b) => b.id)).toEqual(['b', 'c']);
    const one = sectionSetColumns(s, 1);
    expect(one.columns[0]!.map((b) => b.id)).toEqual(['a', 'b', 'c']);
    const grown = sectionSetColumns(two, 3);
    expect(grown.columns).toHaveLength(3);
    expect(grown.columns[2]).toEqual([]);
    expect(sectionSetColumns(s, 0).columns).toHaveLength(1);
    expect(sectionSetColumns(s, 9).columns).toHaveLength(3);
  });

  it('collects fields inside section columns for the signing envelope', () => {
    const doc: BlockDocument = [
      field('f1', 'r1'),
      section('s', [[field('f2', 'r2')], [field('f3', 'r1'), text('t', 'T') as SectionChild]]),
    ];
    expect(allFields(doc).map((f) => f.id)).toEqual(['f1', 'f2', 'f3']);
    expect(fieldsForRole(doc, 'r1').map((f) => f.id)).toEqual(['f1', 'f3']);
  });

  it('flattens sections into document order', () => {
    const doc: BlockDocument = [
      text('a', 'A'),
      section('s', [[text('b', 'B') as SectionChild], [text('c', 'C') as SectionChild]]),
      text('d', 'D'),
    ];
    expect(flattenBlocks(doc).map((b) => b.id)).toEqual(['a', 's', 'b', 'c', 'd']);
  });

  it('updates runs by id at the top level and inside section columns', () => {
    const doc: BlockDocument = [
      text('a', 'A'),
      section('s', [[{ id: 'h', type: 'heading', level: 2, runs: [{ text: 'Old' }] }]]),
    ];
    const nested = updateRunsById(doc, 'h', [{ text: 'New' }]);
    const sec = nested[1]!;
    const h = sec.type === 'section' ? sec.columns[0]![0]! : null;
    expect(h && 'runs' in h ? runsToPlainText(h.runs) : '').toBe('New');
    // only runs change — level and siblings are untouched, original doc unmodified
    expect(h && h.type === 'heading' ? h.level : 0).toBe(2);
    const secBefore = doc[1]!;
    const hBefore = secBefore.type === 'section' ? secBefore.columns[0]![0]! : null;
    expect(hBefore && 'runs' in hBefore ? runsToPlainText(hBefore.runs) : '').toBe('Old');

    const top = updateRunsById(doc, 'a', [{ text: 'A2' }]);
    const a = top[0]!;
    expect(a.type === 'text' ? runsToPlainText(a.runs) : '').toBe('A2');
    // unknown id → same reference (no-op)
    expect(updateRunsById(doc, 'nope', [{ text: 'X' }])).toBe(doc);
  });
});

describe('assertBlockDocument (runtime boundary validation)', () => {
  const validDoc: BlockDocument = [
    { id: 'h', type: 'heading', level: 1, runs: [{ text: 'Hi' }, { variable: 'A' }] },
    { id: 't', type: 'text', runs: [{ text: 'Body', bold: true }] },
    { id: 'img', type: 'image', src: 'data:image/png;base64,x', alt: 'x', width: 0.5 },
    { id: 'tbl', type: 'table', header: true, rows: [[[{ text: 'C' }]]] },
    { id: 'd', type: 'divider' },
    { id: 'pb', type: 'page-break' },
    { id: 'f', type: 'field', fieldType: 'signature', roleId: 'r1', label: 'S', required: true },
    {
      id: 's',
      type: 'section',
      style: { backgroundColor: '#eef2ff', borderColor: '#c7d2fe', padding: 16 },
      columns: [[{ id: 'st', type: 'text', runs: [{ text: 'In' }] }], []],
    },
  ];

  it('accepts a valid document (round-trips unchanged)', () => {
    expect(assertBlockDocument(validDoc)).toEqual(validDoc);
  });

  it('rejects non-arrays and unknown block types', () => {
    expect(() => assertBlockDocument({} as never)).toThrow();
    expect(() => assertBlockDocument([{ id: 'x', type: 'script' }] as never)).toThrow();
    expect(() => assertBlockDocument([{ type: 'text', runs: [] }] as never)).toThrow(); // no id
  });

  it('rejects forged sections: nesting, page-breaks inside, bad columns, bad style', () => {
    const forge = (patch: object): unknown => [
      { id: 's', type: 'section', style: { padding: 8 }, columns: [[]], ...patch },
    ];
    // a section inside a section (the signing-envelope bypass)
    expect(() =>
      assertBlockDocument(
        forge({
          columns: [[{ id: 's2', type: 'section', style: { padding: 8 }, columns: [[]] }]],
        }) as never,
      ),
    ).toThrow();
    // page-break inside a column
    expect(() =>
      assertBlockDocument(forge({ columns: [[{ id: 'pb', type: 'page-break' }]] }) as never),
    ).toThrow();
    // columns not an array / empty / too many / non-array column
    expect(() => assertBlockDocument(forge({ columns: {} }) as never)).toThrow();
    expect(() => assertBlockDocument(forge({ columns: [] }) as never)).toThrow();
    expect(() => assertBlockDocument(forge({ columns: [[], [], [], []] }) as never)).toThrow();
    expect(() => assertBlockDocument(forge({ columns: [{}] }) as never)).toThrow();
    // style abuse: giant/negative/NaN padding, non-hex colours
    expect(() => assertBlockDocument(forge({ style: { padding: 250 } }) as never)).toThrow();
    expect(() => assertBlockDocument(forge({ style: { padding: -5 } }) as never)).toThrow();
    expect(() => assertBlockDocument(forge({ style: { padding: NaN } }) as never)).toThrow();
    expect(() =>
      assertBlockDocument(
        forge({ style: { padding: 8, backgroundColor: 'url(javascript:x)' } }) as never,
      ),
    ).toThrow();
  });

  it('rejects malformed runs, fields and images', () => {
    expect(() =>
      assertBlockDocument([{ id: 't', type: 'text', runs: [{ nope: 1 }] }] as never),
    ).toThrow();
    expect(() =>
      assertBlockDocument([
        { id: 'f', type: 'field', fieldType: 'exec', roleId: 'r', label: 'x', required: true },
      ] as never),
    ).toThrow();
    expect(() =>
      assertBlockDocument([{ id: 'i', type: 'image', src: 'data:x', alt: '', width: 7 }] as never),
    ).toThrow();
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

  it('sees variables referenced inside section columns', () => {
    const doc: BlockDocument = [
      section('s', [
        [{ id: 'h', type: 'heading', level: 2, runs: [{ variable: 'Inner.A' }] }],
        [{ id: 't', type: 'text', runs: [{ variable: 'Inner.B' }] }],
      ]),
    ];
    expect(referencedVariables(doc)).toEqual(['Inner.A', 'Inner.B']);
  });
});
