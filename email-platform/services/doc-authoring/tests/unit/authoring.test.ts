import { describe, expect, it } from 'vitest';
import {
  createAuthoring,
  SequentialIds,
  StubPdfRenderer,
  type Actor,
  type Block,
  type Clock,
} from '../../src/index';

class FixedClock implements Clock {
  private t = new Date('2026-07-14T10:00:00.000Z');
  now(): Date {
    return this.t;
  }
}

const OWNER: Actor = { email: 'owner@acme.com' };
const OTHER: Actor = { email: 'other@else.com' };
const ADMIN: Actor = { email: 'admin@acme.com', canManageAll: true };

const heading = (id: string): Block => ({
  id,
  type: 'heading',
  level: 1,
  runs: [{ text: 'Proposal' }],
});

function setup() {
  const renderer = new StubPdfRenderer();
  const { service } = createAuthoring({
    clock: new FixedClock(),
    ids: new SequentialIds(),
    renderer,
  });
  return { service, renderer };
}

describe('templates', () => {
  it('creates a template with default roles and rejects a blank title', async () => {
    const { service } = setup();
    const tpl = await service.createTemplate(OWNER, { title: 'NDA', category: 'Legal' });
    expect(tpl.roles.map((r) => r.name)).toEqual(['Client', 'Sender']);
    expect(tpl.category).toBe('Legal');
    await expect(service.createTemplate(OWNER, { title: '   ' })).rejects.toThrow(/title/);
  });

  it('rejects duplicate variable names', async () => {
    const { service } = setup();
    await expect(
      service.createTemplate(OWNER, {
        title: 'T',
        variables: [
          { name: 'A', label: 'A' },
          { name: 'A', label: 'A2' },
        ],
      }),
    ).rejects.toThrow(/unique/);
  });

  it('scopes templates to the owner; admin override lists any', async () => {
    const { service } = setup();
    const tpl = await service.createTemplate(OWNER, { title: 'Mine' });
    expect(await service.listTemplates(OTHER)).toHaveLength(0);
    await expect(service.getTemplate(OTHER, tpl.id)).rejects.toThrow(/not found/);
    expect(await service.getTemplate(ADMIN, tpl.id)).toMatchObject({ id: tpl.id });
  });
});

describe('authored documents', () => {
  it('creates from a template as an independent copy', async () => {
    const { service } = setup();
    const tpl = await service.createTemplate(OWNER, {
      title: 'Proposal',
      content: [heading('h1')],
    });
    const doc = await service.createFromTemplate(OWNER, tpl.id);
    expect(doc.templateId).toBe(tpl.id);
    expect(doc.content).toHaveLength(1);
    // editing the doc must not touch the template
    await service.updateDocument(OWNER, doc.id, { content: [heading('h1'), heading('h2')] });
    const freshTpl = await service.getTemplate(OWNER, tpl.id);
    expect(freshTpl.content).toHaveLength(1);
  });

  it('updates content, values and bindings; blocks edits once sent', async () => {
    const { service } = setup();
    const doc = await service.createBlank(OWNER, 'Draft');
    const updated = await service.updateDocument(OWNER, doc.id, {
      variables: [{ name: 'Client.Co', label: 'Company' }],
      variableValues: { 'Client.Co': 'Acme' },
      bindings: [{ roleId: doc.roles[0]!.id, email: 'CLIENT@x.com ', name: ' Jo ' }],
    });
    expect(updated.variableValues['Client.Co']).toBe('Acme');
    expect(updated.bindings[0]).toMatchObject({ email: 'client@x.com', name: 'Jo' });

    await service.markSent(OWNER, doc.id, 'doc-signing-1');
    await expect(service.updateDocument(OWNER, doc.id, { title: 'x' })).rejects.toThrow(/sent/);
  });

  it('rejects forged content the type system cannot stop (nested sections, absurd fan-outs)', async () => {
    const { service } = setup();
    const doc = await service.createBlank(OWNER, 'Draft');
    // a section inside a section: its fields would render in the PDF but never reach the
    // signing envelope (allFields expands one level only)
    const nested = [
      {
        id: 's1',
        type: 'section',
        style: { padding: 8 },
        columns: [
          [
            {
              id: 's2',
              type: 'section',
              style: { padding: 8 },
              columns: [
                [
                  {
                    id: 'f1',
                    type: 'field',
                    fieldType: 'signature',
                    roleId: doc.roles[0]!.id,
                    label: 'Sign',
                    required: true,
                  },
                ],
              ],
            },
          ],
        ],
      },
    ];
    await expect(
      service.updateDocument(OWNER, doc.id, { content: nested as never }),
    ).rejects.toThrow(/nest/);
    // unbounded column fan-out (RangeError DoS in the renderer)
    const fanout = [
      {
        id: 's',
        type: 'section',
        style: { padding: 8 },
        columns: Array.from({ length: 200 }, () => []),
      },
    ];
    await expect(
      service.updateDocument(OWNER, doc.id, { content: fanout as never }),
    ).rejects.toThrow(/columns/);
    // and the same guard protects template creation
    await expect(
      service.createTemplate(OWNER, { title: 'T', content: fanout as never }),
    ).rejects.toThrow(/columns/);
  });

  it('attaches and detaches an e-stamp snapshot via ContentPatch (SYS-DAU-006)', async () => {
    const { service } = setup();
    const doc = await service.createBlank(OWNER, 'Agreement');
    expect(doc.stamp).toBeNull();
    const stamp = {
      stampId: 'stamp-1',
      certificateNumber: 'IN-EST/KL/2026/ABCD',
      documentType: 'AGREEMENT',
      stampValue: 500,
      currency: 'INR',
      payableState: 'KL',
      issuedBy: 'e-Stamp (simulated) — KL',
      issuedAt: '2026-07-14T10:00:00.000Z',
      validUntil: '2027-07-14T10:00:00.000Z',
      parties: ['A', 'B'],
      status: 'acquired' as const,
      hasUploadedDoc: false,
      simulated: true,
    };
    const stamped = await service.updateDocument(OWNER, doc.id, { stamp });
    expect(stamped.stamp?.certificateNumber).toBe('IN-EST/KL/2026/ABCD');
    // an unrelated patch keeps the stamp
    const retitled = await service.updateDocument(OWNER, doc.id, { title: 'Renamed' });
    expect(retitled.stamp?.stampId).toBe('stamp-1');
    // explicit null detaches
    const detached = await service.updateDocument(OWNER, doc.id, { stamp: null });
    expect(detached.stamp).toBeNull();
    // malformed snapshots are rejected (defense-in-depth against forged client payloads)
    await expect(
      service.updateDocument(OWNER, doc.id, {
        stamp: { ...stamp, stampValue: 'lots' as unknown as number },
      }),
    ).rejects.toThrow(/stampValue/);
    await expect(
      service.updateDocument(OWNER, doc.id, {
        stamp: { ...stamp, status: 'forged' as 'acquired' },
      }),
    ).rejects.toThrow(/unknown status/);
  });

  it('saves an authored document back as a template', async () => {
    const { service } = setup();
    const doc = await service.createBlank(OWNER, 'Reusable');
    await service.updateDocument(OWNER, doc.id, { content: [heading('h1')] });
    const tpl = await service.saveAsTemplate(OWNER, doc.id, 'Saved template');
    expect(tpl.title).toBe('Saved template');
    expect(tpl.content).toHaveLength(1);
  });
});

describe('rendering & signer derivation', () => {
  it('renders substituted content and refuses an empty document', async () => {
    const { service, renderer } = setup();
    const doc = await service.createBlank(OWNER, 'Doc');
    await expect(service.renderPdf(OWNER, doc.id)).rejects.toThrow(/empty/);
    await service.updateDocument(OWNER, doc.id, {
      content: [{ id: 't', type: 'text', runs: [{ variable: 'Client.Co' }] }],
      variables: [{ name: 'Client.Co', label: 'Company' }],
      variableValues: { 'Client.Co': 'Acme' },
    });
    const { bytes, title } = await service.renderPdf(OWNER, doc.id);
    expect(title).toBe('Doc');
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
    // renderer received the raw (unsubstituted) content + values; it substitutes internally
    expect(renderer.last?.variableValues).toEqual({ 'Client.Co': 'Acme' });
  });

  it('derives ordered signers only for roles that own a field and have a bound email', async () => {
    const { service } = setup();
    const doc = await service.createBlank(OWNER, 'Doc');
    const [client, sender] = doc.roles;
    await service.updateDocument(OWNER, doc.id, {
      content: [
        {
          id: 'f1',
          type: 'field',
          fieldType: 'signature',
          roleId: client!.id,
          label: 'Sign',
          required: true,
        },
      ],
      bindings: [
        { roleId: client!.id, email: 'client@x.com' },
        { roleId: sender!.id, email: 'sender@x.com' },
      ],
    });
    const fresh = await service.getDocument(OWNER, doc.id);
    // only the client owns a field → only the client is a signer
    expect(service.signersFor(fresh).map((s) => s.email)).toEqual(['client@x.com']);
  });
});
