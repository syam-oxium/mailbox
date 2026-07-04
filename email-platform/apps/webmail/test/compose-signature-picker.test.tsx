import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ToastProvider } from '@app/components/toast';
import {
  buildSignatureOptions,
  defaultSignatureSelection,
  COMPANY_SIGNATURE_ID,
} from '@app/lib/signature-options';
import type { SignatureView } from '@app/components/signature-manager';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@app/lib/mail-actions', () => ({
  sendMail: vi.fn(async () => ({ ok: true, message: 'Message sent', sentId: 'm1' })),
  undoReply: vi.fn(async () => {}),
  suggestRecipients: vi.fn(async () => []),
}));

import { ComposeWindow } from '@app/components/compose-window';

const personal: SignatureView[] = [
  { id: 'p1', name: 'Work', html: '<p data-sig="work">Regards, Ada</p>', fromAddresses: [] },
];
const COMPANY_HTML = '<p data-sig="company">Ada — Acme Inc</p>';

function renderComposer(source: {
  signatures: SignatureView[];
  defaultSignatureId: string | null;
  companySignatureHtml: string;
}) {
  const options = buildSignatureOptions(source);
  const initialId = defaultSignatureSelection(source);
  return render(
    <ToastProvider>
      <ComposeWindow
        open
        onOpenChange={() => {}}
        from="ada@acme.com"
        signatureOptions={options}
        initialSignatureId={initialId}
      />
    </ToastProvider>,
  );
}

/** The hidden input the RichTextEditor submits as the message body. */
function bodyValue(container: HTMLElement): string {
  return (container.querySelector('input[name="body"]') as HTMLInputElement | null)?.value ?? '';
}

beforeEach(() => vi.clearAllMocks());

describe('ComposeWindow company signature (SYS-MBX-007)', () => {
  it('seeds the company signature by default when the user has no personal default', () => {
    const { container } = renderComposer({
      signatures: personal,
      defaultSignatureId: null,
      companySignatureHtml: COMPANY_HTML,
    });
    expect(bodyValue(container)).toContain('data-sig="company"');
    expect(
      screen.getByRole('button', { name: /Signature: Company signature/i }),
    ).toBeInTheDocument();
  });

  it('lets a personal default win over the company signature', () => {
    const { container } = renderComposer({
      signatures: personal,
      defaultSignatureId: 'p1',
      companySignatureHtml: COMPANY_HTML,
    });
    expect(bodyValue(container)).toContain('data-sig="work"');
    expect(screen.getByRole('button', { name: /Signature: Work/i })).toBeInTheDocument();
  });

  it('switches the seeded signature to a personal one, then to None', () => {
    const { container } = renderComposer({
      signatures: personal,
      defaultSignatureId: null,
      companySignatureHtml: COMPANY_HTML,
    });
    // Starts on Company.
    expect(bodyValue(container)).toContain('data-sig="company"');

    // Switch to the personal "Work" signature.
    fireEvent.click(screen.getByRole('button', { name: /Signature: Company signature/i }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Work' }));
    expect(bodyValue(container)).toContain('data-sig="work"');
    expect(bodyValue(container)).not.toContain('data-sig="company"');

    // Switch to None → empty body.
    fireEvent.click(screen.getByRole('button', { name: /Signature: Work/i }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'None' }));
    expect(bodyValue(container)).not.toContain('data-sig');
  });

  it('offers no picker when there are no switchable signatures', () => {
    renderComposer({ signatures: [], defaultSignatureId: null, companySignatureHtml: '' });
    expect(screen.queryByRole('button', { name: /^Signature:/i })).toBeNull();
  });

  it('exposes Company signature as an explicit picker option with a stable id', () => {
    const options = buildSignatureOptions({
      signatures: personal,
      defaultSignatureId: null,
      companySignatureHtml: COMPANY_HTML,
    });
    expect(options.find((o) => o.id === COMPANY_SIGNATURE_ID)?.name).toBe('Company signature');
  });
});
