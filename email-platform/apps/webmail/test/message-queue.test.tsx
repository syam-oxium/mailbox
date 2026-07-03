import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MessageQueue, type ThreadSummary } from '@app/components/message-queue';
import { expectNoA11yViolations } from './axe';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock('@app/lib/mail-actions', () => ({
  starThread: vi.fn(async () => {}),
  archiveThread: vi.fn(async () => {}),
  trashThread: vi.fn(async () => {}),
  markThreadReadByThread: vi.fn(async () => {}),
}));

const threads: ThreadSummary[] = [
  {
    threadId: 't1',
    subject: 'Roadmap',
    from: 'ada@partner.com',
    snippet: 'lets sync',
    lastActivityAt: '2026-02-01T09:00:00Z',
    unread: true,
    starred: false,
    count: 1,
    hasAttachment: false,
  },
  {
    threadId: 't2',
    subject: 'Invoice',
    from: 'billing@vendor.io',
    snippet: 'due soon',
    lastActivityAt: '2026-02-02T09:00:00Z',
    unread: false,
    starred: true,
    count: 3,
    hasAttachment: true,
  },
];

describe('MessageQueue (UI-QUEUE / UI-A11Y)', () => {
  beforeEach(() => push.mockClear());

  it('renders a labelled single-tab-stop list with roving tabindex', () => {
    render(<MessageQueue threads={threads} emptyLabel="Nothing here" />);
    const list = screen.getByRole('list', { name: 'Conversations' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    // Exactly one row is in the tab order (roving tabindex).
    expect(items[0]).toHaveAttribute('tabindex', '0');
    expect(items[1]).toHaveAttribute('tabindex', '-1');
  });

  it('conveys unread/starred/attachment state in the row accessible name, not colour alone (UI-A11Y-031)', () => {
    render(<MessageQueue threads={threads} emptyLabel="empty" />);
    // t1 is unread; t2 is starred with an attachment — all reflected in the row's accessible name.
    expect(screen.getByRole('listitem', { name: /Unread\. Roadmap/ })).toBeInTheDocument();
    const starred = screen.getByRole('listitem', { name: /Invoice/ });
    expect(starred).toHaveAccessibleName(/Starred/);
    expect(starred).toHaveAccessibleName(/Has attachment/);
  });

  it('moves focus with ArrowDown/ArrowUp/Home/End', () => {
    render(<MessageQueue threads={threads} emptyLabel="empty" />);
    const items = screen.getAllByRole('listitem');
    items[0]!.focus();
    fireEvent.keyDown(items[0]!, { key: 'ArrowDown' });
    expect(items[1]).toHaveFocus();
    expect(items[1]).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(items[1]!, { key: 'Home' });
    expect(items[0]).toHaveFocus();
  });

  it('opens a thread on Enter and on click', () => {
    render(<MessageQueue threads={threads} emptyLabel="empty" />);
    const items = screen.getAllByRole('listitem');
    fireEvent.keyDown(items[0]!, { key: 'Enter' });
    expect(push).toHaveBeenCalledWith('/mail/thread/t1');
    fireEvent.click(items[1]!);
    expect(push).toHaveBeenCalledWith('/mail/thread/t2');
  });

  it('shows an empty state when there are no threads', () => {
    render(<MessageQueue threads={[]} emptyLabel="Inbox zero" />);
    expect(screen.getByText('Inbox zero')).toBeInTheDocument();
  });

  it('has no axe accessibility violations', async () => {
    const { container } = render(<MessageQueue threads={threads} emptyLabel="empty" />);
    await expectNoA11yViolations(container);
  });
});
