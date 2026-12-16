import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const saveWhatsAppCredentialAction = vi.fn(async () => ({ ok: true, message: 'Saved.' }));
const clearWhatsAppCredentialAction = vi.fn(async () => ({ ok: true, message: 'Cleared.' }));
const verifyWhatsAppAction = vi.fn(async () => ({ ok: true, message: 'Connected.' }));
vi.mock('@app/app/mail/crm/actions', () => ({
  saveWhatsAppCredentialAction: (...args: unknown[]) =>
    saveWhatsAppCredentialAction(...(args as [])),
  clearWhatsAppCredentialAction: (...args: unknown[]) =>
    clearWhatsAppCredentialAction(...(args as [])),
  verifyWhatsAppAction: (...args: unknown[]) => verifyWhatsAppAction(...(args as [])),
}));

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { ConnectionPanel } from '@app/app/mail/crm/components/connection-panel';

const CREDENTIALS = [
  {
    key: 'phoneNumberId',
    envVar: 'WHATSAPP_PHONE_NUMBER_ID',
    label: 'Phone number ID',
    description: 'Meta’s numeric id for the number.',
    secret: false,
    steps: ['Open WhatsApp → API Setup.', 'Copy the Phone number ID.'],
    source: null,
    preview: null,
  },
  {
    key: 'accessToken',
    envVar: 'WHATSAPP_ACCESS_TOKEN',
    label: 'Access token',
    description: 'Permanent system-user token.',
    secret: true,
    steps: ['Create a system user.', 'Generate a token.'],
    source: 'saved',
    preview: '••••abcd',
  },
] as const;

function renderPanel(overrides: Partial<Parameters<typeof ConnectionPanel>[0]> = {}) {
  return render(
    <ConnectionPanel
      connected={false}
      canManage
      webhookUrl="https://mail.example.com/api/crm/whatsapp/webhook"
      credentials={CREDENTIALS.map((c) => ({ ...c, steps: [...c.steps] }))}
      {...overrides}
    />,
  );
}

describe('ConnectionPanel', () => {
  beforeEach(() => {
    saveWhatsAppCredentialAction.mockClear();
    clearWhatsAppCredentialAction.mockClear();
    refresh.mockClear();
  });

  it('shows presence badges and expands a credential into instructions + save field', () => {
    renderPanel();
    expect(screen.getByText('Not set')).toBeInTheDocument();
    expect(screen.getByText('Saved in settings')).toBeInTheDocument();

    // Collapsed: no instructions or inputs yet.
    expect(screen.queryByText('Open WhatsApp → API Setup.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Phone number ID/ }));
    expect(screen.getByText('Open WhatsApp → API Setup.')).toBeInTheDocument();
    expect(screen.getByText('Copy the Phone number ID.')).toBeInTheDocument();
    // The env fallback is documented per credential.
    expect(screen.getByText('WHATSAPP_PHONE_NUMBER_ID')).toBeInTheDocument();
  });

  it('masks secret inputs and shows the server-computed hint, never a raw value', () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Access token/ }));
    const input = screen.getByLabelText(/Current value: ••••abcd/);
    expect(input).toHaveAttribute('type', 'password');
  });

  it('saves through the action and refreshes so the server-rendered status updates', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Phone number ID/ }));

    const input = screen.getByPlaceholderText('e.g. 123456789012345');
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: '123456' } });
    expect(save).toBeEnabled();
    fireEvent.click(save);

    await waitFor(() =>
      expect(saveWhatsAppCredentialAction).toHaveBeenCalledWith('phoneNumberId', '123456'),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('offers Clear only for values saved in settings', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Phone number ID/ }));
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Access token/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(clearWhatsAppCredentialAction).toHaveBeenCalledWith('accessToken'));
  });

  it('hides the save form from non-admins but keeps the instructions', () => {
    renderPanel({ canManage: false });
    fireEvent.click(screen.getByRole('button', { name: /Phone number ID/ }));
    expect(screen.getByText('Open WhatsApp → API Setup.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.getByText(/Ask an admin to save this credential/)).toBeInTheDocument();
  });
});
