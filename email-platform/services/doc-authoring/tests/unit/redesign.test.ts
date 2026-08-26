import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  assertBlockDocument,
  cloneBlockWithNewIds,
  isSectionChildType,
  wrapIntoColumns,
  type Block,
  type BlockDocument,
  type FieldBlock,
  type SectionBlock,
  type TextBlock,
} from '../../src/domain/blocks';
import { assertTheme, DEFAULT_THEME, THEME_PRESETS } from '../../src/domain/theme';
import { PdfLibRenderer } from '../../src/adapters/outbound/pdf-lib-renderer';
import type { RenderInput } from '../../src/ports/outbound/repositories';

const field = (over: Partial<FieldBlock> = {}): FieldBlock => ({
  id: over.id ?? 'f1',
  type: 'field',
  fieldType: 'text',
  roleId: 'r1',
  label: 'Field',
  required: true,
  ...over,
});

// 1×1 transparent PNG.
const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('choice-field validation', () => {
  it('accepts a dropdown with options and a placeholder', () => {
    const doc: BlockDocument = [
      field({ fieldType: 'dropdown', options: ['Yes', 'No'], placeholder: 'Pick one' }),
    ];
    expect(assertBlockDocument(doc)).toBe(doc);
  });

  it('accepts a radio group with options', () => {
    expect(() =>
      assertBlockDocument([field({ fieldType: 'radio', options: ['A', 'B', 'C'] })]),
    ).not.toThrow();
  });

  it('rejects dropdown/radio without options', () => {
    expect(() => assertBlockDocument([field({ fieldType: 'dropdown' })])).toThrow(/option/);
    expect(() => assertBlockDocument([field({ fieldType: 'radio' })])).toThrow(/option/);
  });

  it('rejects options on non-choice fields', () => {
    expect(() => assertBlockDocument([field({ fieldType: 'signature', options: ['x'] })])).toThrow(
      /options/,
    );
  });

  it('rejects empty, oversized and overlong option lists', () => {
    expect(() => assertBlockDocument([field({ fieldType: 'radio', options: [] })])).toThrow();
    expect(() =>
      assertBlockDocument([
        field({ fieldType: 'radio', options: Array.from({ length: 21 }, (_, i) => `o${i}`) }),
      ]),
    ).toThrow(/at most/);
    expect(() =>
      assertBlockDocument([field({ fieldType: 'radio', options: ['x'.repeat(121)] })]),
    ).toThrow();
  });

  it('rejects a hostile placeholder', () => {
    expect(() => assertBlockDocument([field({ placeholder: 'p'.repeat(201) })])).toThrow();
  });
});

describe('theme validation', () => {
  it('accepts the default theme and every preset', () => {
    expect(assertTheme(DEFAULT_THEME)).toEqual(DEFAULT_THEME);
    for (const preset of THEME_PRESETS) expect(() => assertTheme(preset.theme)).not.toThrow();
  });

  it('rejects unknown families, bad colours and out-of-range numbers', () => {
    expect(() => assertTheme({ ...DEFAULT_THEME, fontFamily: 'comic-sans' })).toThrow();
    expect(() => assertTheme({ ...DEFAULT_THEME, accentColor: 'red' })).toThrow();
    expect(() => assertTheme({ ...DEFAULT_THEME, headingScale: 2.5 })).toThrow();
    expect(() => assertTheme({ ...DEFAULT_THEME, bodySize: 30 })).toThrow();
    expect(() => assertTheme(null)).toThrow();
  });

  it('strips unknown keys', () => {
    const themed = assertTheme({ ...DEFAULT_THEME, evil: 'payload' });
    expect('evil' in themed).toBe(false);
  });
});

describe('cloneBlockWithNewIds', () => {
  const nextId = (() => {
    let n = 0;
    return () => `new-${++n}`;
  })();

  it('re-mints every id in a section, leaving the original untouched', () => {
    const section: SectionBlock = {
      id: 's1',
      type: 'section',
      style: { padding: 8 },
      columns: [
        [{ id: 'c1', type: 'text', runs: [{ text: 'hi' }] } as TextBlock],
        [field({ id: 'c2' })],
      ],
    };
    const clone = cloneBlockWithNewIds(section, nextId) as SectionBlock;
    expect(clone.id).not.toBe('s1');
    const cloneIds = clone.columns.flat().map((c) => c.id);
    expect(cloneIds).not.toContain('c1');
    expect(cloneIds).not.toContain('c2');
    expect(section.id).toBe('s1');
    expect(section.columns[0]![0]!.id).toBe('c1');
  });

  it('clones a leaf block with a fresh id', () => {
    const text: Block = { id: 't1', type: 'text', runs: [{ text: 'x' }] };
    const clone = cloneBlockWithNewIds(text, nextId);
    expect(clone.id).not.toBe('t1');
    expect(clone).toMatchObject({ type: 'text' });
  });
});

describe('wrapIntoColumns', () => {
  const text = (id: string): TextBlock => ({ id, type: 'text', runs: [{ text: id }] });

  it('replaces the target leaf with a two-column section (dropped side honoured)', () => {
    const doc: BlockDocument = [text('a'), text('b')];
    const right = wrapIntoColumns(doc, 'a', text('new'), 'right', 'sec-1');
    const section = right[0] as SectionBlock;
    expect(section.type).toBe('section');
    expect(section.columns[0]![0]!.id).toBe('a');
    expect(section.columns[1]![0]!.id).toBe('new');
    const left = wrapIntoColumns(doc, 'a', text('new'), 'left', 'sec-2');
    expect((left[0] as SectionBlock).columns[0]![0]!.id).toBe('new');
    expect(doc[0]!.id).toBe('a');
  });

  it('is a no-op for unknown ids and non-leaf targets', () => {
    const section: SectionBlock = {
      id: 's',
      type: 'section',
      style: { padding: 0 },
      columns: [[]],
    };
    const doc: BlockDocument = [section];
    expect(wrapIntoColumns(doc, 'missing', text('n'), 'left', 'x')).toBe(doc);
    expect(wrapIntoColumns(doc, 's', text('n'), 'left', 'x')).toBe(doc);
    expect(isSectionChildType('section')).toBe(false);
    expect(isSectionChildType('page-break')).toBe(false);
    expect(isSectionChildType('text')).toBe(true);
  });
});

describe('PdfLibRenderer — marks, images, choice fields, themes', () => {
  const baseInput = (content: BlockDocument, theme = DEFAULT_THEME): RenderInput => ({
    title: 'Spec',
    content,
    variables: [],
    variableValues: {},
    roles: [{ id: 'r1', name: 'Client', color: '#2563eb' }],
    stamp: null,
    theme,
  });

  const parsePages = async (bytes: Uint8Array): Promise<number> =>
    (await PDFDocument.load(bytes)).getPageCount();

  it('renders styled runs, an embedded image and every field type', async () => {
    const content: BlockDocument = [
      { id: 'h', type: 'heading', level: 1, runs: [{ text: 'Agreement' }] },
      {
        id: 't',
        type: 'text',
        runs: [
          { text: 'plain ' },
          { text: 'bold', bold: true },
          { text: ' italic', italic: true },
          { text: ' both', bold: true, italic: true },
          { text: ' under', underline: true },
        ],
      },
      { id: 'img', type: 'image', src: PNG_DATA_URL, alt: 'logo', width: 0.5 },
      field({ id: 'f-sig', fieldType: 'signature' }),
      field({ id: 'f-check', fieldType: 'checkbox' }),
      field({ id: 'f-radio', fieldType: 'radio', options: ['Yes', 'No'] }),
      field({ id: 'f-drop', fieldType: 'dropdown', options: ['A', 'B'], placeholder: 'Pick' }),
    ];
    const bytes = await new PdfLibRenderer().render(baseInput(content));
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(await parsePages(bytes)).toBeGreaterThan(0);
  });

  it('renders marks and choice fields inside section columns', async () => {
    const content: BlockDocument = [
      {
        id: 's',
        type: 'section',
        style: { backgroundColor: '#eef2ff', padding: 12 },
        columns: [
          [{ id: 'c1', type: 'text', runs: [{ text: 'left bold', bold: true }] }],
          [field({ id: 'c2', fieldType: 'radio', options: ['One', 'Two', 'Three'] })],
        ],
      },
    ];
    const bytes = await new PdfLibRenderer().render(baseInput(content));
    expect(await parsePages(bytes)).toBe(1);
  });

  it('honours the theme font family and survives a malformed image', async () => {
    const content: BlockDocument = [
      { id: 'h', type: 'heading', level: 2, runs: [{ text: 'Classic look' }] },
      { id: 'bad', type: 'image', src: 'data:image/png;base64,not-base64!!!', alt: '', width: 1 },
    ];
    const classic = THEME_PRESETS.find((p) => p.name === 'Classic')!.theme;
    const bytes = await new PdfLibRenderer().render(baseInput(content, classic));
    expect(await parsePages(bytes)).toBe(1);
  });

  it('still opens with the stamp certificate page under a theme', async () => {
    const input: RenderInput = {
      ...baseInput([{ id: 't', type: 'text', runs: [{ text: 'body' }] }]),
      stamp: {
        stampId: 'st-1',
        certificateNumber: 'IN-KL-XYZ',
        issuedBy: 'SHCIL',
        issuedAt: '2026-08-01',
        validUntil: '2027-08-01',
        documentType: 'AGREEMENT',
        stampValue: 100,
        currency: 'INR',
        payableState: 'KL',
        parties: ['A', 'B'],
        status: 'acquired',
        simulated: true,
        hasUploadedDoc: false,
      },
    };
    const bytes = await new PdfLibRenderer().render(input);
    expect(await parsePages(bytes)).toBe(2);
  });
});
