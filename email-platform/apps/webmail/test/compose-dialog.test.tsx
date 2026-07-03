import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';
import { ToastProvider } from '@app/components/toast';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@app/lib/mail-actions', () => ({
  sendMail: vi.fn(async () => ({ ok: true, message: 'Message sent', sentId: 'm1' })),
  undoReply: vi.fn(async () => {}),
  suggestRecipients: vi.fn(async () => []),
}));

import { ComposeDialog } from '@app/components/compose-dialog';

function renderDialog() {
  return render(
    <ToastProvider>
      <ComposeDialog />
    </ToastProvider>,
  );
}

describe('ComposeDialog (UI-COMP / UI-A11Y dialog semantics)', () => {
  it('exposes a Compose trigger and opens a labelled modal dialog', async () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /compose/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('New message')).toBeInTheDocument();
    expect(dialog).toHaveAccessibleName('New message');
  });

  it('exposes accessible To (recipient combobox), Subject and Message fields', async () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /compose/i }));
    await screen.findByRole('dialog');
    const to = screen.getByLabelText('To recipients');
    expect(to).toHaveAttribute('role', 'combobox');
    expect(screen.getByLabelText('Subject')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeInTheDocument();
  });

  it('has no axe violations while open', async () => {
    const { baseElement } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /compose/i }));
    await screen.findByRole('dialog');
    await waitFor(() => expectNoA11yViolations(baseElement));
  });
});
