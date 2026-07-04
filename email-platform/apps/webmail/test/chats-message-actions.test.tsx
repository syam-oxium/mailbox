import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import { MessageRow } from '@app/app/mail/chats/thread/message-row';
import type { MessageVM } from '@app/app/mail/chats/thread/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const noop = () => {};

function baseMessage(overrides: Partial<MessageVM> = {}): MessageVM {
  return {
    id: 'm1',
    conversationId: 'c1',
    senderEmail: 'ada@acme.com',
    senderName: 'Ada Lovelace',
    body: 'Hello there',
    createdAt: '2026-07-03T10:00:00.000Z',
    mine: false,
    reactions: [],
    ...overrides,
  };
}

function renderRow(message: MessageVM, handlers: Partial<Parameters<typeof MessageRow>[0]> = {}) {
  return render(
    <TooltipProvider>
      <MessageRow
        message={message}
        showHeader
        onReact={noop}
        onEdit={noop}
        onDelete={noop}
        onOpenThread={noop}
        {...handlers}
      />
    </TooltipProvider>,
  );
}

describe('chats / message actions (Pin + Forward)', () => {
  it('shows "Pin to channel" and calls onPin when the message is not pinned', () => {
    const onPin = vi.fn();
    renderRow(baseMessage({ pinned: false }), { onPin });
    const pin = screen.getByRole('button', { name: 'Pin to channel' });
    fireEvent.click(pin);
    expect(onPin).toHaveBeenCalledTimes(1);
    // The toggle shows Pin, not Unpin, for an unpinned message.
    expect(screen.queryByRole('button', { name: 'Unpin from channel' })).toBeNull();
  });

  it('toggles to "Unpin from channel" and calls onUnpin when the message is pinned', () => {
    const onUnpin = vi.fn();
    renderRow(baseMessage({ pinned: true }), { onUnpin });
    // A pinned message renders the "Pinned to this conversation" label above the header.
    expect(screen.getByText('Pinned to this conversation')).toBeInTheDocument();
    const unpin = screen.getByRole('button', { name: 'Unpin from channel' });
    fireEvent.click(unpin);
    expect(onUnpin).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Pin to channel' })).toBeNull();
  });

  it('opens the forward flow via onForward from the action bar', () => {
    const onForward = vi.fn();
    renderRow(baseMessage(), { onForward });
    fireEvent.click(screen.getByRole('button', { name: 'Forward message' }));
    expect(onForward).toHaveBeenCalledTimes(1);
  });

  it('renders a "Forwarded from" attribution when forwardedFrom is set', () => {
    renderRow(
      baseMessage({
        body: 'passing this along',
        forwardedFrom: {
          messageId: 'src1',
          conversationId: 'c2',
          senderEmail: 'grace@acme.com',
          senderName: 'Grace Hopper',
        },
      }),
    );
    expect(screen.getByText(/Forwarded from/)).toBeInTheDocument();
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
  });
});
