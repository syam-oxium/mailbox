import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('@app/lib/actions', () => ({ createUser: vi.fn(async () => ({ ok: true })) }));

import { CreateUserForm } from '@app/app/(admin)/users/users-form';

const DOMAINS = ['acme.com', 'oxium.org'];

describe('CreateUserForm (UI-ADM / SYS-IDN provisioning)', () => {
  it('labels name, email and role controls', () => {
    render(<CreateUserForm domains={DOMAINS} />);
    expect(screen.getByLabelText('Name')).toBeRequired();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Role')).toBeInTheDocument();
  });

  it('splits the email into a local part and a verified-domain selector', () => {
    render(<CreateUserForm domains={DOMAINS} />);
    const localPart = screen.getByLabelText('Email');
    expect(localPart).toHaveAttribute('name', 'localPart');
    // Local part must reject '@' and whitespace.
    expect(localPart).toHaveAttribute('pattern', '[^@\\s]+');
    // Every verified domain is offered as an option.
    expect(screen.getByRole('option', { name: 'acme.com' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'oxium.org' })).toBeInTheDocument();
  });

  it('offers an optional designation / job title field', () => {
    render(<CreateUserForm domains={DOMAINS} />);
    const designation = screen.getByLabelText('Designation / job title');
    expect(designation).toHaveAttribute('name', 'designation');
    // Optional — must not block submission when left blank.
    expect(designation).not.toBeRequired();
  });

  it('offers least-privilege roles in the role selector', () => {
    render(<CreateUserForm domains={DOMAINS} />);
    const role = screen.getByLabelText('Role');
    expect(role).toHaveValue('user');
    expect(screen.getByRole('option', { name: 'Compliance officer' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Delegated admin' })).toBeInTheDocument();
  });

  it('replaces the password field with a "generated on save" hint when generate is checked', () => {
    render(<CreateUserForm domains={DOMAINS} />);
    expect(screen.getByLabelText('Initial password')).toBeInTheDocument();

    fireEvent.click(
      screen.getByLabelText('Generate a strong password (user must change on first login)'),
    );

    expect(screen.queryByLabelText('Initial password')).not.toBeInTheDocument();
    expect(screen.getByText('Generated on save')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = render(<CreateUserForm domains={DOMAINS} />);
    await expectNoA11yViolations(container);
  });
});
