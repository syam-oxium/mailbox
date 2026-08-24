import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NotificationPrompt } from '@app/app/mail/notifications/notification-prompt';

function setup(overrides: Partial<Parameters<typeof NotificationPrompt>[0]> = {}) {
  const props = {
    open: true,
    busy: false,
    onEnable: vi.fn(),
    onDismiss: vi.fn(),
    onNever: vi.fn(),
    ...overrides,
  };
  render(<NotificationPrompt {...props} />);
  return props;
}

describe('NotificationPrompt (login-time ask)', () => {
  it('offers all three answers and explains what will be notified', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Enable notifications' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Don't ask again" })).toBeInTheDocument();
    expect(screen.getByText(/New email as it arrives/i)).toBeInTheDocument();
    expect(screen.getByText(/click\s+the notification to join straight away/i)).toBeInTheDocument();
  });

  it('each answer reports the choice it stands for', () => {
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Enable notifications' }));
    expect(props.onEnable).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: "Don't ask again" }));
    expect(props.onNever).toHaveBeenCalledTimes(1);
    // The permanent choice must never be inferred from the soft one.
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismissing with Escape is the SOFT no, never "don\'t ask again"', () => {
    const props = setup();
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onNever).not.toHaveBeenCalled();
  });

  it('disables every answer while the browser permission request is in flight', () => {
    setup({ busy: true });
    expect(screen.getByRole('button', { name: /Waiting for your browser/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeDisabled();
    expect(screen.getByRole('button', { name: "Don't ask again" })).toBeDisabled();
  });

  it('renders nothing when closed', () => {
    setup({ open: false });
    expect(screen.queryByRole('button', { name: 'Enable notifications' })).not.toBeInTheDocument();
  });
});
