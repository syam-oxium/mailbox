import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  FileAuthoredDocumentRepo,
  FileTemplateRepo,
  PdfLibRenderer,
  type AuthoredDocument,
  type Block,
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
});
