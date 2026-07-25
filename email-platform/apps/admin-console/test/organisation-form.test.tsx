import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('@app/lib/actions', () => ({
  updateOrg: vi.fn(async () => ({ ok: true })),
  uploadOrgDocument: vi.fn(async () => ({ ok: true })),
  deleteOrgDocument: vi.fn(async () => ({ ok: true })),
}));

import { OrganisationForm } from '@app/app/(admin)/organisation/organisation-form';
import { OrgDocuments } from '@app/app/(admin)/organisation/org-documents';

describe('OrganisationForm (org identity)', () => {
  it('pre-fills the name and website inputs', () => {
    render(<OrganisationForm orgId="org-default" name="Acme Inc." website="https://acme.com" />);
    expect(screen.getByLabelText('Organisation name')).toHaveValue('Acme Inc.');
    expect(screen.getByLabelText('Website')).toHaveValue('https://acme.com');
  });

  it('requires the organisation name', () => {
    render(<OrganisationForm orgId="org-default" name="" website="" />);
    expect(screen.getByLabelText('Organisation name')).toBeRequired();
  });

  it('has no axe violations', async () => {
    const { container } = render(
      <OrganisationForm orgId="org-default" name="Acme Inc." website="acme.com" />,
    );
    await expectNoA11yViolations(container);
  });
});

describe('OrgDocuments (company documents)', () => {
  const DOCS = [
    { id: 'doc-1', filename: 'certificate.pdf', sizeBytes: 2048 },
    { id: 'doc-2', filename: 'letterhead.png', sizeBytes: 1_572_864 },
  ];

  it('shows an empty state when there are no documents', () => {
    render(<OrgDocuments orgId="org-default" documents={[]} />);
    expect(screen.getByText('No company documents uploaded yet.')).toBeInTheDocument();
  });

  it('lists each document with a human-readable size and a delete control', () => {
    render(<OrgDocuments orgId="org-default" documents={DOCS} />);
    expect(screen.getByText('certificate.pdf')).toBeInTheDocument();
    expect(screen.getByText('2.0 KB')).toBeInTheDocument();
    expect(screen.getByText('1.5 MB')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete certificate.pdf' })).toBeInTheDocument();
  });

  it('exposes a file upload control', () => {
    render(<OrgDocuments orgId="org-default" documents={[]} />);
    const input = screen.getByLabelText('Document to upload');
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('name', 'file');
  });

  it('has no axe violations', async () => {
    const { container } = render(<OrgDocuments orgId="org-default" documents={DOCS} />);
    await expectNoA11yViolations(container);
  });
});
