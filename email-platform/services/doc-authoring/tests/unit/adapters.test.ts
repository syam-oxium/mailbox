import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  FileAuthoredDocumentRepo,
  FileTemplateRepo,
  PdfLibRenderer,
  prependPdf,
  type AuthoredDocument,
  type Block,
  type DocumentStampInfo,
  type RenderInput,
  type Template,
} from '../../src/index';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'authoring-test-'));
}

const TEMPLATE: Template = {
  id: 'tpl-1',
  title: 'NDA',
  ownerId: 'owner@acme.com',
  category: 'Legal',
  content: [{ id: 'h', type: 'heading', level: 1, runs: [{ text: 'NDA' }] }],
  variables: [{ name: 'Client.Co', label: 'Company' }],
  roles: [{ id: 'r1', name: 'Client', color: '#2563eb' }],
  theme: null,
  createdAt: '2026-07-14T10:00:00.000Z',
  updatedAt: '2026-07-14T10:00:00.000Z',
};

describe('file stores', () => {
  it('round-trips templates and scopes by owner across instances', async () => {
    const dir = tmp();
    await new FileTemplateRepo(dir).save(TEMPLATE);
    const again = new FileTemplateRepo(dir);
    expect(await again.get('tpl-1')).toMatchObject({ title: 'NDA' });
    expect((await again.listByOwner('owner@acme.com')).map((t) => t.id)).toEqual(['tpl-1']);
    expect(await again.listByOwner('nobody@x.com')).toEqual([]);
    await again.delete('tpl-1');
    expect(await new FileTemplateRepo(dir).get('tpl-1')).toBeNull();
  });

  it('round-trips authored documents', async () => {
    const dir = tmp();
    const doc: AuthoredDocument = {
      id: 'adoc-1',
      title: 'Draft',
      ownerId: 'owner@acme.com',
      templateId: 'tpl-1',
      content: [],
      variables: [],
      variableValues: {},
      roles: [],
      bindings: [],
      stamp: null,
      theme: null,
      status: 'draft',
      signingDocumentId: null,
      createdAt: '2026-07-14T10:00:00.000Z',
      updatedAt: '2026-07-14T10:00:00.000Z',
    };
    await new FileAuthoredDocumentRepo(dir).save(doc);
    expect(await new FileAuthoredDocumentRepo(dir).get('adoc-1')).toMatchObject({ title: 'Draft' });
  });
});

describe('pdf-lib renderer', () => {
  it('renders every block type to a valid multi-page PDF', async () => {
    const content: Block[] = [
      {
        id: 'h1',
        type: 'heading',
        level: 1,
        runs: [{ text: 'Proposal for ' }, { variable: 'Client.Co' }],
      },
      { id: 't1', type: 'text', runs: [{ text: 'Bold', bold: true }, { text: ' and plain.' }] },
      { id: 'div', type: 'divider' },
      {
        id: 'tbl',
        type: 'table',
        header: true,
        rows: [
          [[{ text: 'Item' }], [{ text: 'Price' }]],
          [[{ text: 'Design' }], [{ text: '$1000' }]],
        ],
      },
      { id: 'pb', type: 'page-break' },
      {
        id: 'f1',
        type: 'field',
        fieldType: 'signature',
        roleId: 'r1',
        label: 'Sign here',
        required: true,
      },
    ];
    const input: RenderInput = {
      title: 'Proposal',
      content,
      variables: [{ name: 'Client.Co', label: 'Company', sample: 'Acme' }],
      variableValues: { 'Client.Co': 'Globex' },
      roles: [{ id: 'r1', name: 'Client', color: '#2563eb' }],
    };
    const bytes = await new PdfLibRenderer().render(input);
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2); // split at the page-break
  });

  it('opens a stamped agreement with the e-stamp certificate page + metadata (SYS-DAU-006)', async () => {
    const stamp: DocumentStampInfo = {
      stampId: 'stamp-1',
      certificateNumber: 'IN-EST/KL/2026/ABCD',
      documentType: 'AGREEMENT',
      stampValue: 500,
      currency: 'INR',
      payableState: 'KL',
      issuedBy: 'e-Stamp (simulated) — KL',
      issuedAt: '2026-07-14T10:00:00.000Z',
      validUntil: '2027-07-14T10:00:00.000Z',
      parties: ['Acme Inc', 'Globex Corporation'],
      status: 'acquired',
      hasUploadedDoc: false,
      simulated: true,
    };
    const input: RenderInput = {
      title: 'Service Agreement',
      content: [{ id: 't', type: 'text', runs: [{ text: 'Terms.' }] }],
      variables: [],
      variableValues: {},
      roles: [],
      stamp,
    };
    const bytes = await new PdfLibRenderer().render(input);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2); // stamp certificate page + one content page
    expect(pdf.getSubject()).toContain('IN-EST/KL/2026/ABCD');
    expect(pdf.getKeywords()).toContain('stamp-1');
    // no stamp → single page, no stamp metadata
    const plain = await new PdfLibRenderer().render({ ...input, stamp: null });
    expect((await PDFDocument.load(plain)).getPageCount()).toBe(1);
    // uploaded e-stamp paper → the bridge prepends the real PDF, so no generated page here
    const uploaded = await new PdfLibRenderer().render({
      ...input,
      stamp: { ...stamp, hasUploadedDoc: true },
    });
    expect((await PDFDocument.load(uploaded)).getPageCount()).toBe(1);
  });

  it('survives non-Latin text everywhere (WinAnsi-safe fallback)', async () => {
    const input: RenderInput = {
      title: 'करार / Agreement 🤝',
      content: [
        { id: 'h', type: 'heading', level: 1, runs: [{ text: 'Deal 🤝 “smart quotes”' }] },
        {
          id: 't',
          type: 'text',
          runs: [{ text: '本契約は双方の合意に基づく。Consideration: ₹5,00,000' }],
        },
        {
          id: 'tbl',
          type: 'table',
          header: true,
          rows: [[[{ text: 'पक्ष' }], [{ text: '₹500' }]]],
        },
        {
          id: 'f',
          type: 'field',
          fieldType: 'signature',
          roleId: 'r1',
          label: 'हस्ताक्षर',
          required: true,
        },
      ],
      variables: [],
      variableValues: {},
      roles: [{ id: 'r1', name: 'श्री रमेश', color: '#2563eb' }],
      stamp: {
        stampId: 'stamp-1',
        certificateNumber: 'IN-EST/KL/2026/ABCD',
        documentType: 'AGREEMENT',
        stampValue: 500,
        currency: 'INR',
        payableState: 'KL',
        issuedBy: 'e-Stamp (simulated) — KL',
        issuedAt: 't',
        validUntil: 't',
        parties: ['श्री रमेश कुमार', 'Acme Inc'],
        status: 'acquired',
        hasUploadedDoc: false,
        simulated: true,
      },
    };
    const bytes = await new PdfLibRenderer().render(input);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  });

  it('renders a styled section with side-by-side columns and a field inside (fits one page)', async () => {
    const content: Block[] = [
      { id: 'h', type: 'heading', level: 2, runs: [{ text: 'Two columns' }] },
      {
        id: 's',
        type: 'section',
        style: { backgroundColor: '#eef2ff', borderColor: '#c7d2fe', padding: 12 },
        columns: [
          [
            { id: 'c1h', type: 'heading', level: 3, runs: [{ text: 'Left' }] },
            {
              id: 'c1t',
              type: 'text',
              runs: [{ text: 'Left column body with ' }, { variable: 'Client.Co' }],
            },
            {
              id: 'c1f',
              type: 'field',
              fieldType: 'signature',
              roleId: 'r1',
              label: 'Sign',
              required: true,
            },
          ],
          [
            { id: 'c2t', type: 'text', runs: [{ text: 'Right column body.' }] },
            {
              id: 'c2tbl',
              type: 'table',
              header: true,
              rows: [
                [[{ text: 'Item' }], [{ text: 'Qty' }]],
                [[{ text: 'Design' }], [{ text: '2' }]],
              ],
            },
            { id: 'c2d', type: 'divider' },
          ],
        ],
      },
      { id: 'after', type: 'text', runs: [{ text: 'After the section.' }] },
    ];
    const bytes = await new PdfLibRenderer().render({
      title: 'Sectioned',
      content,
      variables: [{ name: 'Client.Co', label: 'Company', sample: 'Acme' }],
      variableValues: {},
      roles: [{ id: 'r1', name: 'Client', color: '#2563eb' }],
    });
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    // The section's children must actually be drawn: an identical render with the columns
    // emptied has to produce a materially smaller content stream.
    const hollow = await new PdfLibRenderer().render({
      title: 'Sectioned',
      content: content.map((b) => (b.type === 'section' ? { ...b, columns: [[], []] } : b)),
      variables: [{ name: 'Client.Co', label: 'Company', sample: 'Acme' }],
      variableValues: {},
      roles: [{ id: 'r1', name: 'Client', color: '#2563eb' }],
    });
    expect(bytes.length).toBeGreaterThan(hollow.length + 300);
  });

  it('moves a section that no longer fits to a fresh page instead of splitting it', async () => {
    const filler: Block[] = Array.from({ length: 28 }, (_, i) => ({
      id: `t${i}`,
      type: 'text',
      runs: [{ text: `Paragraph ${i}` }],
    }));
    const section: Block = {
      id: 's',
      type: 'section',
      style: { backgroundColor: '#fef3c7', padding: 12 },
      columns: [
        Array.from({ length: 5 }, (_, i) => ({
          id: `s${i}`,
          type: 'text' as const,
          runs: [{ text: `Boxed line ${i}` }],
        })),
      ],
    };
    const bytes = await new PdfLibRenderer().render({
      title: 'Push',
      content: [...filler, section],
      variables: [],
      variableValues: {},
      roles: [],
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  });

  it('degrades a taller-than-a-page section to stacked flow without losing content', async () => {
    const section: Block = {
      id: 's',
      type: 'section',
      style: { backgroundColor: '#eef2ff', padding: 12 },
      columns: [
        Array.from({ length: 60 }, (_, i) => ({
          id: `s${i}`,
          type: 'text' as const,
          runs: [{ text: `Line ${i}` }],
        })),
      ],
    };
    const bytes = await new PdfLibRenderer().render({
      title: 'Tall',
      content: [section],
      variables: [],
      variableValues: {},
      roles: [],
    });
    // Content flows across pages (nothing dropped) even though the background degrades.
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(2);
  });

  it('prepends an uploaded e-stamp PDF ahead of the rendered instrument', async () => {
    const front = await PDFDocument.create();
    front.addPage([595, 842]);
    front.addPage([595, 842]);
    const body = await PDFDocument.create();
    body.setTitle('Instrument');
    body.addPage([595, 842]);

    const merged = await prependPdf(
      new Uint8Array(await front.save()),
      new Uint8Array(await body.save()),
    );
    const result = await PDFDocument.load(merged);
    expect(result.getPageCount()).toBe(3);
    expect(result.getTitle()).toBe('Instrument'); // body metadata wins
  });
});
