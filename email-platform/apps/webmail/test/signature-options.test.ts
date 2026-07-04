import { describe, it, expect } from 'vitest';
import {
  buildSignatureOptions,
  defaultSignatureSelection,
  signatureHtmlFor,
  COMPANY_SIGNATURE_ID,
  NO_SIGNATURE_ID,
} from '@app/lib/signature-options';
import type { SignatureView } from '@app/components/signature-manager';

const personal: SignatureView[] = [
  { id: 'p1', name: 'Work', html: '<p>Work sig</p>', fromAddresses: [] },
  { id: 'p2', name: 'Casual', html: '<p>Cheers</p>', fromAddresses: [] },
];

describe('buildSignatureOptions', () => {
  it('lists Company signature first (when present), then personal, then None', () => {
    const opts = buildSignatureOptions({
      signatures: personal,
      defaultSignatureId: null,
      companySignatureHtml: '<p>Acme Inc</p>',
    });
    expect(opts.map((o) => o.id)).toEqual([COMPANY_SIGNATURE_ID, 'p1', 'p2', NO_SIGNATURE_ID]);
    expect(opts[0]).toMatchObject({ name: 'Company signature', html: '<p>Acme Inc</p>' });
    expect(opts.at(-1)).toMatchObject({ id: NO_SIGNATURE_ID, name: 'None', html: '' });
  });

  it('omits the Company entry when there is no rendered company template', () => {
    const opts = buildSignatureOptions({
      signatures: personal,
      defaultSignatureId: null,
      companySignatureHtml: '',
    });
    expect(opts.map((o) => o.id)).toEqual(['p1', 'p2', NO_SIGNATURE_ID]);
  });
});

describe('defaultSignatureSelection', () => {
  it('seeds the Company signature when the user has no personal default and a template exists', () => {
    expect(
      defaultSignatureSelection({
        signatures: personal,
        defaultSignatureId: null,
        companySignatureHtml: '<p>Acme Inc</p>',
      }),
    ).toBe(COMPANY_SIGNATURE_ID);
  });

  it('lets a personal default win over the company signature', () => {
    expect(
      defaultSignatureSelection({
        signatures: personal,
        defaultSignatureId: 'p2',
        companySignatureHtml: '<p>Acme Inc</p>',
      }),
    ).toBe('p2');
  });

  it('falls back to None when there is neither a personal default nor a company template', () => {
    expect(
      defaultSignatureSelection({
        signatures: personal,
        defaultSignatureId: null,
        companySignatureHtml: '',
      }),
    ).toBe(NO_SIGNATURE_ID);
  });

  it('ignores a stale personal default id that no longer resolves', () => {
    expect(
      defaultSignatureSelection({
        signatures: personal,
        defaultSignatureId: 'gone',
        companySignatureHtml: '<p>Acme Inc</p>',
      }),
    ).toBe(COMPANY_SIGNATURE_ID);
  });
});

describe('signatureHtmlFor', () => {
  it('resolves the HTML for a selected option and empty for None/unknown', () => {
    const opts = buildSignatureOptions({
      signatures: personal,
      defaultSignatureId: null,
      companySignatureHtml: '<p>Acme Inc</p>',
    });
    expect(signatureHtmlFor(opts, COMPANY_SIGNATURE_ID)).toBe('<p>Acme Inc</p>');
    expect(signatureHtmlFor(opts, 'p1')).toBe('<p>Work sig</p>');
    expect(signatureHtmlFor(opts, NO_SIGNATURE_ID)).toBe('');
    expect(signatureHtmlFor(opts, 'nope')).toBe('');
  });
});
