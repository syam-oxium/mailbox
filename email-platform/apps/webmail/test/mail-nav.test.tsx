import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('next/navigation', () => ({ usePathname: () => '/mail/Inbox' }));

import { MailNav } from '@app/components/mail-nav';

const folders = [
  { name: 'Inbox', unread: 3 },
  { name: 'Sent', unread: 0 },
  { name: 'Spam', unread: 1 },
];

describe('MailNav (UI-SHELL / UI-IA landmarks)', () => {
  it('renders a labelled navigation landmark', () => {
    render(<MailNav folders={folders} />);
    expect(screen.getByRole('navigation', { name: 'Mailbox folders' })).toBeInTheDocument();
  });

  it('marks the active folder with aria-current=page', () => {
    render(<MailNav folders={folders} />);
    const inbox = screen.getByRole('link', { name: /Inbox/ });
    expect(inbox).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /Sent/ })).not.toHaveAttribute('aria-current');
  });

  it('announces unread counts with an accessible label, not a bare number', () => {
    render(<MailNav folders={folders} />);
    const inbox = screen.getByRole('link', { name: /Inbox/ });
    expect(within(inbox).getByLabelText('3 unread')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = render(<MailNav folders={folders} />);
    await expectNoA11yViolations(container);
  });
});
