import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ToastProvider } from '@app/components/toast';
import { COLLAPSE_QUOTES_KEY } from '@app/lib/use-collapse-quotes';

const push = vi.fn();
let currentSearch = 'thread=t1&sort=oldest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  usePathname: () => '/mail/Inbox',
  useSearchParams: () => new URLSearchParams(currentSearch),
}));
vi.mock('@app/lib/mail-actions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@app/lib/mail-actions')>();
  return {
    ...actual,
    snoozeThread: vi.fn(async () => {}),
    archiveThread: vi.fn(async () => {}),
    trashThread: vi.fn(async () => {}),
    markThreadReadByThread: vi.fn(async () => {}),
    starThread: vi.fn(async () => {}),
  };
});

import { ThreadView, type ThreadViewData } from '@app/components/thread-view';

const thread: ThreadViewData = {
  threadId: 't1',
  subject: 'Quarterly update',
  messages: [
    {
      id: 'm1',
      from: 'alice@example.com',
      to: ['me@example.com'],
      receivedAt: '2024-01-01T00:00:00.000Z',
      time: 'Jan 1',
      body: '<p>Latest reply.</p><blockquote><p>Older quoted text</p></blockquote>',
    },
  ],
};

function renderView() {
  return render(
    <ToastProvider>
      <ThreadView thread={thread} />
    </ToastProvider>,
  );
}

describe('ThreadView reading-pane controls (UI-THREAD)', () => {
  beforeEach(() => {
    push.mockClear();
    currentSearch = 'thread=t1&sort=oldest';
    window.localStorage.clear();
  });

  it('closes via the X button, dropping the thread param and preserving others', () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Close conversation' }));
    expect(push).toHaveBeenCalledWith('/mail/Inbox?sort=oldest');
  });

  it('closes on Escape when focus is not inside an input', () => {
    renderView();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(push).toHaveBeenCalledWith('/mail/Inbox?sort=oldest');
  });

  it('does not close on Escape when the target is an input', () => {
    renderView();
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(push).not.toHaveBeenCalled();
    input.remove();
  });

  it('persists the collapse-quotes preference to localStorage', async () => {
    renderView();
    // Default is true (collapsed): quoted text hidden behind the capsule.
    expect(screen.queryByText('Older quoted text')).toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: 'Collapse quoted text' }));
    await waitFor(() => expect(window.localStorage.getItem(COLLAPSE_QUOTES_KEY)).toBe('false'));
    // Turning collapse off reveals the quoted text inline.
    expect(screen.getByText('Older quoted text')).toBeInTheDocument();
  });
});
