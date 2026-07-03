import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('@app/lib/actions', () => ({ createUser: vi.fn(async () => ({ ok: true })) }));

import { CreateUserForm } from '@app/app/(admin)/users/users-form';

describe('CreateUserForm (UI-ADM / SYS-IDN provisioning)', () => {
  it('labels name, email and role controls', () => {
    render(<CreateUserForm />);
    expect(screen.getByLabelText('Name')).toBeRequired();
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Role')).toBeInTheDocument();
  });

  it('offers least-privilege roles in the role selector', () => {
    render(<CreateUserForm />);
    const role = screen.getByLabelText('Role');
    expect(role).toHaveValue('user');
    expect(screen.getByRole('option', { name: 'Compliance officer' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Delegated admin' })).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = render(<CreateUserForm />);
    await expectNoA11yViolations(container);
  });
});
