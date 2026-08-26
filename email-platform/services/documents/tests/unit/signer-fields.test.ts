import { describe, expect, it } from 'vitest';
import {
  CapturingNotifier,
  cleanFieldValues,
  createDocuments,
  createSigners,
  SequentialIds,
  type Clock,
  type DocumentActor,
  type SignerFieldSpec,
} from '../../src/index';

class FixedClock implements Clock {
  private t = new Date('2026-08-27T10:00:00.000Z');
  now(): Date {
    return this.t;
  }
}

class TestTokens {
  private n = 0;
  mint(): string {
    this.n += 1;
    return `token-${this.n}`;
  }
}

const OWNER: DocumentActor = { email: 'owner@acme.com' };
const PDF = {
  filename: 'contract.pdf',
  contentType: 'application/pdf',
  bytes: new TextEncoder().encode('%PDF-1.4\n%test-fixture'),
};

const FIELDS: SignerFieldSpec[] = [
  { id: 'f-po', label: 'PO number', type: 'text', required: true },
  { id: 'f-date', label: 'Effective date', type: 'date', required: false },
  { id: 'f-terms', label: 'Accept terms', type: 'checkbox', required: true },
  { id: 'f-plan', label: 'Plan', type: 'dropdown', required: true, options: ['Basic', 'Pro'] },
];

function setup() {
  const { service } = createDocuments({
    notifier: new CapturingNotifier(),
    clock: new FixedClock(),
    ids: new SequentialIds(),
    tokens: new TestTokens(),
  });
  return service;
}

describe('signer field specs', () => {
  it('carries validated specs onto the minted signers', () => {
    const signers = createSigners(
      [{ email: 'a@x.com', fields: FIELDS }, { email: 'b@x.com' }],
      () => 't',
    );
    expect(signers[0]!.fields).toHaveLength(4);
    expect(signers[1]!.fields).toBeUndefined();
  });

  it('rejects duplicate ids, bad types, and optionless choice fields', () => {
    const dup = [FIELDS[0]!, { ...FIELDS[0]! }];
    expect(() => createSigners([{ email: 'a@x.com', fields: dup }], () => 't')).toThrow(/unique/);
    expect(() =>
      createSigners(
        [{ email: 'a@x.com', fields: [{ ...FIELDS[0]!, type: 'magic' as never }] }],
        () => 't',
      ),
    ).toThrow(/unknown/);
    expect(() =>
      createSigners(
        [{ email: 'a@x.com', fields: [{ id: 'x', label: 'X', type: 'radio', required: true }] }],
        () => 't',
      ),
    ).toThrow(/option/);
  });
});

describe('cleanFieldValues', () => {
  it('accepts a complete submission and drops empty optionals', () => {
    const cleaned = cleanFieldValues(FIELDS, {
      'f-po': ' PO-42 ',
      'f-date': '',
      'f-terms': 'Yes',
      'f-plan': 'Pro',
    });
    expect(cleaned).toEqual({ 'f-po': 'PO-42', 'f-terms': 'Yes', 'f-plan': 'Pro' });
  });

  it('rejects unknown ids, non-option choices, and non-Yes/No checkboxes', () => {
    expect(() => cleanFieldValues(FIELDS, { ghost: 'x' })).toThrow(/unknown field/);
    expect(() =>
      cleanFieldValues(FIELDS, { 'f-po': 'x', 'f-terms': 'Yes', 'f-plan': 'Enterprise' }),
    ).toThrow(/not an option/);
    expect(() =>
      cleanFieldValues(FIELDS, { 'f-po': 'x', 'f-terms': 'maybe', 'f-plan': 'Pro' }),
    ).toThrow(/Yes or No/);
  });

  it('enforces required fields — a required checkbox must be Yes', () => {
    expect(() => cleanFieldValues(FIELDS, { 'f-terms': 'Yes', 'f-plan': 'Pro' })).toThrow(
      /"PO number" is required/,
    );
    expect(() =>
      cleanFieldValues(FIELDS, { 'f-po': 'x', 'f-terms': 'No', 'f-plan': 'Pro' }),
    ).toThrow(/"Accept terms" is required/);
  });

  it('caps value length', () => {
    expect(() =>
      cleanFieldValues(FIELDS, {
        'f-po': 'x'.repeat(2001),
        'f-terms': 'Yes',
        'f-plan': 'Pro',
      }),
    ).toThrow(/too long/);
  });
});

describe('field collection through the envelope', () => {
  it('blocks signing until required values arrive, then records them on the signer', async () => {
    const service = setup();
    const doc = await service.createDocument(OWNER, 'MSA', PDF);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'client@x.com', name: 'Client', fields: FIELDS }],
      linkBase: 'https://mail.example',
    });
    const token = request.signers[0]!.token;

    await expect(service.signByToken(token, { typedName: 'Client C.' })).rejects.toThrow(
      /required/,
    );

    const signed = await service.signByToken(token, {
      typedName: 'Client C.',
      fieldValues: { 'f-po': 'PO-7', 'f-terms': 'Yes', 'f-plan': 'Basic' },
    });
    expect(signed.status).toBe('completed');
    const signer = signed.signers[0]!;
    expect(signer.fieldValues).toEqual({ 'f-po': 'PO-7', 'f-terms': 'Yes', 'f-plan': 'Basic' });
  });

  it('signers without fields keep the original behavior', async () => {
    const service = setup();
    const doc = await service.createDocument(OWNER, 'MSA', PDF);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'plain@x.com' }],
      linkBase: 'https://mail.example',
    });
    const signed = await service.signByToken(request.signers[0]!.token, { typedName: 'P' });
    expect(signed.status).toBe('completed');
    expect(signed.signers[0]!.fieldValues).toBeUndefined();
  });
});
