import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@app/lib/mail-actions', () => ({
  searchSuggest: vi.fn(async () => ({
    contacts: [{ name: 'Substack', email: 'on+product@substack.com' }],
    threads: [
      {
        threadId: 't1',
        subject: 'What the markets are saying',
        participants: ['mailer@substack.com', 'sam@acme.com'],
      },
    ],
  })),
}));

import { SearchPalette } from '@app/components/search-palette';

beforeEach(() => push.mockClear());

describe('SearchPalette (Notion search flow)', () => {
  it('renders nothing when closed', () => {
    render(<SearchPalette open={false} onOpenChange={() => {}} />);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('surfaces View all results, Contacts and Threads as you type', async () => {
    const { container } = render(<SearchPalette open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'substack' } });

    expect(await screen.findByRole('option', { name: /View all results/i })).toBeInTheDocument();
    // Sections arrive after the debounced suggestion fetch resolves.
    expect(await screen.findByText('Contacts')).toBeInTheDocument();
    expect(await screen.findByText('Threads')).toBeInTheDocument();
    // The query is highlighted in a <mark>.
    expect(container.querySelector('mark')).not.toBeNull();
  });

  it('opens full results on Enter', async () => {
    render(<SearchPalette open onOpenChange={() => {}} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'markets' } });
    await waitFor(() => screen.getByRole('option', { name: /View all results/i }));
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(push).toHaveBeenCalledWith('/mail/Inbox?q=markets');
  });

  it('filters by sender when a contact is chosen', async () => {
    render(<SearchPalette open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'substack' } });
    const contact = await screen.findByRole('option', { name: /on\+product@substack\.com/i });
    fireEvent.click(contact);
    expect(push).toHaveBeenCalledWith('/mail/Inbox?q=from%3Aon%2Bproduct%40substack.com');
  });

  it('opens the conversation when a thread is chosen', async () => {
    render(<SearchPalette open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'markets' } });
    const thread = await screen.findByRole('option', { name: /What the markets are saying/i });
    fireEvent.click(thread);
    expect(push).toHaveBeenCalledWith('/mail/thread/t1');
  });

  it('has no accessibility violations', async () => {
    const { container } = render(<SearchPalette open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sub' } });
    await waitFor(() => screen.getByRole('option', { name: /View all results/i }));
    await expectNoA11yViolations(container);
  });
});
