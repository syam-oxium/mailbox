import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('@app/lib/actions', () => ({ runGenesis: vi.fn(async () => ({ ok: true })) }));

import { GenesisForm } from '@app/app/genesis/genesis-form';

describe('GenesisForm (UI-ADM-005 first-run bootstrap)', () => {
  it('requires name, admin email and recovery contact', () => {
    render(<GenesisForm />);
    expect(screen.getByLabelText('Your name')).toBeRequired();
    expect(screen.getByLabelText('Admin email address')).toBeRequired();
    expect(screen.getByLabelText(/Recovery/)).toBeRequired();
  });

  it('uses an email input type for email fields', () => {
    render(<GenesisForm />);
    expect(screen.getByLabelText('Admin email address')).toHaveAttribute('type', 'email');
  });

  it('gates activation on a phishing-resistant 2SV checkbox', () => {
    render(<GenesisForm />);
    expect(screen.getByRole('checkbox', { name: /phishing-resistant 2-step/ })).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = render(<GenesisForm />);
    await expectNoA11yViolations(container);
  });
});
