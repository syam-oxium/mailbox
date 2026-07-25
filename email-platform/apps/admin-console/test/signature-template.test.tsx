import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('@app/lib/actions', () => ({
  updateOrg: vi.fn(async () => ({ ok: true })),
  uploadOrgDocument: vi.fn(async () => ({ ok: true })),
  deleteOrgDocument: vi.fn(async () => ({ ok: true })),
}));

import { SignatureTemplate } from '@app/app/(admin)/organisation/signature-template';

// The recognised template variables, mirroring SIGNATURE_TEMPLATE_VARIABLES from the identity
// service. Passed as a prop because the client component must not import the service index (Node
// file adapters would leak into the browser bundle); the server page supplies the real list.
const VARS = ['name', 'email', 'designation', 'organization', 'website'] as const;

describe('SignatureTemplate (company signature)', () => {
  it('renders an insert-button for every known template variable', () => {
    render(
      <SignatureTemplate
        orgId="org-default"
        name="Acme Inc."
        website="acme.com"
        signatureTemplate=""
        variables={VARS}
      />,
    );
    for (const token of [
      '{{name}}',
      '{{email}}',
      '{{designation}}',
      '{{organization}}',
      '{{website}}',
    ]) {
      expect(screen.getByRole('button', { name: token })).toBeInTheDocument();
    }
  });

  it('carries name + website as hidden inputs so a template save never wipes them', () => {
    const { container } = render(
      <SignatureTemplate
        orgId="org-default"
        name="Acme Inc."
        website="https://acme.com"
        signatureTemplate=""
        variables={VARS}
      />,
    );
    const name = container.querySelector('input[name="name"]');
    const website = container.querySelector('input[name="website"]');
    expect(name).toHaveValue('Acme Inc.');
    expect(website).toHaveValue('https://acme.com');
  });

  it('exposes the rich-text editor under the signatureTemplate field name', () => {
    const { container } = render(
      <SignatureTemplate
        orgId="org-default"
        name="Acme Inc."
        website="acme.com"
        signatureTemplate=""
        variables={VARS}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Company signature template' })).toBeInTheDocument();
    expect(container.querySelector('input[name="signatureTemplate"]')).toBeInTheDocument();
  });

  it('shows the device-upload button now that imageUploadUrl is wired to /api/images', () => {
    render(
      <SignatureTemplate
        orgId="org-default"
        name="Acme Inc."
        website="acme.com"
        signatureTemplate=""
        variables={VARS}
      />,
    );
    expect(screen.getByRole('button', { name: 'Upload image' })).toBeInTheDocument();
  });

  it('explains that variables fill in each user’s details automatically', () => {
    render(
      <SignatureTemplate
        orgId="org-default"
        name="Acme Inc."
        website="acme.com"
        signatureTemplate=""
        variables={VARS}
      />,
    );
    expect(screen.getByText(/fill in each user/i)).toBeInTheDocument();
  });

  it('inserts the literal placeholder token into the editor when its button is clicked', () => {
    const { container } = render(
      <SignatureTemplate
        orgId="org-default"
        name="Acme Inc."
        website="acme.com"
        signatureTemplate=""
        variables={VARS}
      />,
    );
    // jsdom does not implement execCommand at all; install a deterministic stand-in that mirrors the
    // real insertText behaviour (drops the value into the focused editable) so the insert path runs.
    const editor = container.querySelector<HTMLElement>('[contenteditable]');
    expect(editor).not.toBeNull();
    const execSpy = vi.fn((_cmd: string, _ui?: boolean, value?: string) => {
      if (editor) editor.append(value ?? '');
      return true;
    });
    (document as unknown as { execCommand: typeof execSpy }).execCommand = execSpy;

    fireEvent.click(screen.getByRole('button', { name: '{{name}}' }));

    expect(execSpy).toHaveBeenCalledWith('insertText', false, '{{name}}');
    expect(editor?.textContent).toContain('{{name}}');
  });

  it('has no axe violations', async () => {
    const { container } = render(
      <SignatureTemplate
        orgId="org-default"
        name="Acme Inc."
        website="acme.com"
        signatureTemplate=""
        variables={VARS}
      />,
    );
    await expectNoA11yViolations(container);
  });
});
