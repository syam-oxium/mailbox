import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ToastProvider } from '@app/components/toast';
import { expectNoA11yViolations } from './axe';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@app/lib/mail-actions', () => ({
  submitReply: vi.fn(async () => ({ ok: false })),
  undoReply: vi.fn(async () => {}),
}));

import { InlineReply } from '@app/components/inline-reply';

function renderReply(overrides: Partial<Parameters<typeof InlineReply>[0]> = {}) {
  const onClose = overrides.onClose ?? vi.fn();
  const result = render(
    <ToastProvider>
      <InlineReply
        messageId="m1"
        mode="reply"
        subject="Re: What the markets are saying"
        defaultTo="substack@example.com"
        onClose={onClose}
        {...overrides}
      />
    </ToastProvider>,
  );
  return { ...result, onClose };
}

describe('InlineReply (Notion inline reply composer)', () => {
  it('shows the recipient and a Send control in reply mode', () => {
    const { container } = renderReply();
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
    expect(container.querySelector('input[name="to"]')).toHaveValue('substack@example.com');
    expect(container.querySelector('input[name="messageId"]')).toHaveValue('m1');
  });

  it('reveals a Cc field on demand', () => {
    renderReply();
    expect(screen.queryByPlaceholderText('name@example.com')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cc' }));
    expect(screen.getByPlaceholderText('name@example.com')).toBeInTheDocument();
  });

  it('lets forwards address a new recipient', () => {
    const { container } = renderReply({ mode: 'forward', defaultTo: '' });
    const to = container.querySelector('input#fwd-to') as HTMLInputElement;
    expect(to).toBeInTheDocument();
    fireEvent.change(to, { target: { value: 'friend@example.com' } });
    expect(to).toHaveValue('friend@example.com');
  });

  it('invokes onClose when discarded', () => {
    const { onClose } = renderReply();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('has no accessibility violations', async () => {
    const { container } = renderReply();
    await expectNoA11yViolations(container);
  });
});
