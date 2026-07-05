import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import { MessageList } from '@app/app/mail/chats/thread/message-list';
import { Composer } from '@app/app/mail/chats/thread/composer';
import type { MessageVM, ThreadMe, ComposerProps } from '@app/app/mail/chats/thread/types';

const me: ThreadMe = { email: 'me@acme.com', name: 'Me Myself' };

function makeMessage(overrides: Partial<MessageVM> = {}): MessageVM {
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

const noop = {
  onReact: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onOpenThread: vi.fn(),
};

describe('MessageList (thread)', () => {
  it('renders a row per message with the sender name and body', () => {
    render(
      <MessageList
        me={me}
        messages={[
          makeMessage({ id: 'm1', body: 'First' }),
          makeMessage({
            id: 'm2',
            body: 'Second',
            senderEmail: 'alan@acme.com',
            senderName: 'Alan Turing',
          }),
        ]}
        {...noop}
      />,
    );
    const list = screen.getByRole('list', { name: 'Messages' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('First')).toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();
    expect(screen.getByText('Alan Turing')).toBeInTheDocument();
  });

  it('shows the empty state when there are no messages', () => {
    render(<MessageList me={me} messages={[]} {...noop} />);
    expect(screen.getByText('No messages yet — say hi.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Messages' })).not.toBeInTheDocument();
  });

  it('renders a tombstone for a deleted message', () => {
    render(
      <MessageList
        me={me}
        messages={[makeMessage({ deletedAt: '2026-07-03T10:05:00.000Z', body: 'secret' })]}
        {...noop}
      />,
    );
    expect(screen.getByText('This message was deleted')).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
  });

  it('marks an edited message with (edited)', () => {
    render(
      <MessageList
        me={me}
        messages={[makeMessage({ editedAt: '2026-07-03T10:06:00.000Z' })]}
        {...noop}
      />,
    );
    expect(screen.getByText('(edited)')).toBeInTheDocument();
  });

  it('toggles an existing reaction chip via onReact with the emoji', () => {
    const onReact = vi.fn();
    render(
      <MessageList
        me={me}
        messages={[makeMessage({ reactions: [{ emoji: '👍', count: 2, mine: false }] })]}
        {...noop}
        onReact={onReact}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /👍 2/ }));
    expect(onReact).toHaveBeenCalledWith('m1', '👍');
  });

  it('adds a reaction through the emoji picker (+ chip)', () => {
    const onReact = vi.fn();
    render(
      <MessageList
        me={me}
        messages={[makeMessage({ reactions: [{ emoji: '👍', count: 1, mine: true }] })]}
        {...noop}
        onReact={onReact}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add reaction' }));
    const picker = screen.getByRole('menu', { name: 'Pick an emoji' });
    fireEvent.click(within(picker).getByRole('menuitem', { name: 'fire' }));
    expect(onReact).toHaveBeenCalledWith('m1', '🔥');
  });

  it('shows edit/delete only for my own messages', () => {
    const { rerender } = render(
      <MessageList me={me} messages={[makeMessage({ mine: false })]} {...noop} />,
    );
    expect(screen.queryByRole('button', { name: 'Edit message' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete message' })).not.toBeInTheDocument();

    rerender(
      <MessageList
        me={me}
        messages={[makeMessage({ mine: true, senderEmail: me.email, senderName: me.name })]}
        {...noop}
      />,
    );
    expect(screen.getByRole('button', { name: 'Edit message' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete message' })).toBeInTheDocument();
  });

  it('edits a message inline and calls onEdit with the new body', () => {
    const onEdit = vi.fn();
    render(
      <MessageList
        me={me}
        messages={[makeMessage({ id: 'm9', mine: true, body: 'old body' })]}
        {...noop}
        onEdit={onEdit}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
    const box = screen.getByRole('textbox', { name: 'Edit message' });
    fireEvent.change(box, { target: { value: 'new body' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    // A plain-message edit carries no format opts (undefined) — the formatted path is covered elsewhere.
    expect(onEdit).toHaveBeenCalledWith('m9', 'new body', undefined);
  });

  it('deletes only after a confirm step', () => {
    const onDelete = vi.fn();
    render(
      <MessageList
        me={me}
        messages={[makeMessage({ id: 'm7', mine: true })]}
        {...noop}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete message' }));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onDelete).toHaveBeenCalledWith('m7');
  });
});

describe('Composer (thread)', () => {
  // The rebuilt composer renders Radix Tooltips (the formatting toolbar + "Aa" toggle), which require a
  // TooltipProvider ancestor — supplied in production by app/mail/layout.tsx around the whole /mail tree.
  const renderComposer = (props: Partial<ComposerProps>) =>
    render(
      <TooltipProvider>
        <Composer placeholder="Message #general" conversationId="c1" onSend={vi.fn()} {...props} />
      </TooltipProvider>,
    );

  it('sends on Enter and clears (plain text carries no format opts)', () => {
    const onSend = vi.fn();
    renderComposer({ onSend });
    const box = screen.getByRole('textbox', { name: 'Message #general' });
    fireEvent.change(box, { target: { value: 'hi team' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    // An unformatted send emits no format opts (undefined trailing arg), staying legacy plain text.
    expect(onSend).toHaveBeenCalledWith('hi team', undefined);
    expect(box).toHaveValue('');
  });

  it('does not send on Shift+Enter (newline)', () => {
    const onSend = vi.fn();
    renderComposer({ onSend });
    const box = screen.getByRole('textbox', { name: 'Message #general' });
    fireEvent.change(box, { target: { value: 'line one' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('trims empty / whitespace-only input and never sends', () => {
    const onSend = vi.fn();
    renderComposer({ onSend });
    const box = screen.getByRole('textbox', { name: 'Message #general' });
    fireEvent.change(box, { target: { value: '   ' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('does not send when disabled', () => {
    const onSend = vi.fn();
    renderComposer({ disabled: true, onSend });
    const box = screen.getByRole('textbox', { name: 'Message #general' });
    fireEvent.change(box, { target: { value: 'nope' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
  });
});
