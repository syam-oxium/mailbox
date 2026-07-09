import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

const setDefaultSignature = vi.fn(async (_id: string | null) => ({ ok: true }));
const deleteSignature = vi.fn(async (_id: string) => ({ ok: true }));

vi.mock('@app/lib/mail-actions', () => ({
  createSignature: vi.fn(async () => ({ ok: false })),
  updateSignature: vi.fn(async () => ({ ok: false })),
  deleteSignature: (id: string) => deleteSignature(id),
  setDefaultSignature: (id: string | null) => setDefaultSignature(id),
}));

import { SignatureManager, type SignatureView } from '@app/components/signature-manager';

const signatures: SignatureView[] = [
  { id: 's1', name: 'Work', html: '<p>Best, Ada</p>', fromAddresses: ['ada@acme.com'] },
  { id: 's2', name: 'Personal', html: '<p>xoxo</p>', fromAddresses: [] },
];

describe('SignatureManager (SYS-MBX-007)', () => {
  it('lists signatures and marks the default', () => {
    render(<SignatureManager signatures={signatures} defaultSignatureId="s1" />);
    expect(screen.getByText('Work')).toBeInTheDocument();
    expect(screen.getByText('Personal')).toBeInTheDocument();
    expect(screen.getByText('Default')).toBeInTheDocument();
    // The from-addresses of the address-scoped signature are surfaced.
    expect(screen.getByText('ada@acme.com')).toBeInTheDocument();
  });

  it('sets a non-default signature as default', () => {
    render(<SignatureManager signatures={signatures} defaultSignatureId="s1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Set “Personal” as default' }));
    expect(setDefaultSignature).toHaveBeenCalledWith('s2');
  });

  it('deletes a signature', () => {
    render(<SignatureManager signatures={signatures} defaultSignatureId="s1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete signature Work' }));
    expect(deleteSignature).toHaveBeenCalledWith('s1');
  });

  it('shows a prominent empty-state call-to-action when there are no signatures', () => {
    render(<SignatureManager signatures={[]} defaultSignatureId={null} />);
    expect(screen.getByText('No signatures yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create your first signature/ })).toBeInTheDocument();
  });

  it('shows the org-managed company signature with a preview and marks it as the default when no personal default exists', () => {
    render(
      <SignatureManager
        signatures={[]}
        defaultSignatureId={null}
        companySignatureHtml="<p>Best regards, Ada at Acme</p>"
      />,
    );
    expect(screen.getByText('Company signature')).toBeInTheDocument();
    expect(screen.getByText('Managed by your organization')).toBeInTheDocument();
    // The rendered template preview is visible so users can see what compose will seed.
    expect(screen.getByText('Best regards, Ada at Acme')).toBeInTheDocument();
    // With no personal default, the company signature is what new messages get.
    expect(screen.getByText('Default for new messages')).toBeInTheDocument();
    // The empty-state no longer claims "nothing exists" when the company signature is in play.
    expect(screen.queryByText('No signatures yet')).not.toBeInTheDocument();
    expect(screen.getByText('No personal signatures yet')).toBeInTheDocument();
  });

  it('does not mark the company signature as default when a personal default exists', () => {
    render(
      <SignatureManager
        signatures={signatures}
        defaultSignatureId="s1"
        companySignatureHtml="<p>Best regards, Ada at Acme</p>"
      />,
    );
    expect(screen.getByText('Company signature')).toBeInTheDocument();
    expect(screen.queryByText('Default for new messages')).not.toBeInTheDocument();
  });

  it('opens the create form with a name field, a rich-text body, and a "Save signature" button', () => {
    render(<SignatureManager signatures={[]} defaultSignatureId={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Create your first signature/ }));
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Signature body')).toHaveAttribute('role', 'textbox');
    expect(screen.getByLabelText('Make this my default signature')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save signature' })).toBeInTheDocument();
  });

  it('labels the edit form primary button "Save changes"', () => {
    render(<SignatureManager signatures={signatures} defaultSignatureId="s1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit signature Work' }));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });

  it('opens the edit form prefilled for an existing signature', () => {
    const { container } = render(
      <SignatureManager signatures={signatures} defaultSignatureId="s1" />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit signature Work' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Work');
    expect(screen.getByLabelText('From addresses (comma-separated)')).toHaveValue('ada@acme.com');
    expect(container.querySelector('input[type="hidden"][name="id"]')).toHaveValue('s1');
  });

  it('has no accessibility violations', async () => {
    const { container } = render(
      <SignatureManager signatures={signatures} defaultSignatureId="s1" />,
    );
    await expectNoA11yViolations(container);
  });
});
