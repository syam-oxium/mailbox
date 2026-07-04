import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TooltipProvider } from '@email-platform/ui';
import type { BookmarkVM } from '@app/app/mail/chats/view-models';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const addBookmarkAction = vi.fn(async () => ({ ok: true }));
const removeBookmarkAction = vi.fn(async () => ({ ok: true }));
vi.mock('@app/app/mail/chats/actions', () => ({
  addBookmarkAction: (...a: unknown[]) => addBookmarkAction(...(a as [])),
  removeBookmarkAction: (...a: unknown[]) => removeBookmarkAction(...(a as [])),
}));

import { BookmarksBar } from '@app/app/mail/chats/header/bookmarks-bar';

function renderBar(bookmarks: BookmarkVM[]) {
  return render(
    <TooltipProvider>
      <BookmarksBar conversationId="channel:general" bookmarks={bookmarks} />
    </TooltipProvider>,
  );
}

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  addBookmarkAction.mockClear();
  removeBookmarkAction.mockClear();
});

describe('chats / bookmarks bar', () => {
  it('renders a chip whose label links to the url with safe rel attributes', () => {
    const { container } = renderBar([{ id: 'b1', url: 'https://acme.com/docs', label: 'Docs' }]);
    const link = container.querySelector('a[href="https://acme.com/docs"]');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toContain('noopener');
    expect(link?.textContent).toBe('Docs');
  });

  it('does not render an anchor for a dangerous-scheme url (defence in depth)', () => {
    const { container } = renderBar([{ id: 'b1', url: 'javascript:alert(1)', label: 'Bad' }]);
    // No anchor is created; the label falls back to inert text.
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('Bad')).toBeInTheDocument();
  });

  it('opens the add dialog and calls addBookmarkAction with the label + url', async () => {
    renderBar([]);
    fireEvent.click(screen.getByRole('button', { name: /Add a bookmark/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Link'), {
      target: { value: 'https://acme.com' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Name/), { target: { value: 'Home' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(addBookmarkAction).toHaveBeenCalledWith('channel:general', 'Home', 'https://acme.com'),
    );
  });

  it('blocks Add for a dangerous-scheme url (client-side guard)', async () => {
    renderBar([]);
    fireEvent.click(screen.getByRole('button', { name: /Add a bookmark/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Link'), {
      target: { value: 'javascript:alert(1)' },
    });
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled();
    expect(within(dialog).getByText('That link is not allowed.')).toBeInTheDocument();
  });

  it('removes a chip via removeBookmarkAction', async () => {
    renderBar([{ id: 'b1', url: 'https://acme.com', label: 'Docs' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Docs' }));
    await waitFor(() => expect(removeBookmarkAction).toHaveBeenCalledWith('channel:general', 'b1'));
  });
});
