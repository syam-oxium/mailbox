import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('@app/lib/mail-actions', () => ({ updateSettings: vi.fn(async () => ({ ok: true })) }));

import { SettingsForm } from '@app/app/mail/settings/settings-form';

const props = {
  theme: 'system',
  keyboardShortcuts: true,
  vacationEnabled: false,
  vacationSubject: 'Away',
  vacationMessage: 'Back Monday',
};

describe('SettingsForm (UI-SET / SYS-MBX-005 personalization)', () => {
  it('groups related controls in labelled fieldsets', () => {
    render(<SettingsForm {...props} />);
    expect(screen.getByRole('group', { name: 'Appearance' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Vacation responder' })).toBeInTheDocument();
  });

  it('no longer renders a signature editor (signatures live in the Signatures card)', () => {
    const { container } = render(<SettingsForm {...props} />);
    expect(screen.queryByRole('group', { name: 'Signature' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Email signature')).not.toBeInTheDocument();
    expect(container.querySelector('input[type="hidden"][name="signature"]')).toBeNull();
  });

  it('exposes every control through an accessible label', () => {
    render(<SettingsForm {...props} />);
    expect(screen.getByLabelText('Theme')).toHaveValue('system');
    expect(screen.getByLabelText('Enable keyboard shortcuts')).toBeChecked();
    expect(screen.getByLabelText('Send automatic replies while away')).not.toBeChecked();
  });

  it('has no axe violations', async () => {
    const { container } = render(<SettingsForm {...props} />);
    await expectNoA11yViolations(container);
  });
});
