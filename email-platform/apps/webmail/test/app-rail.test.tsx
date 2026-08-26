import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

const pathname = vi.hoisted(() => ({ value: '/mail/Inbox' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.value }));

import { AppRail } from '@app/components/app-rail';

const MODULES = [
  'Mail',
  'Calendar',
  'Chats',
  'WhatsApp CRM',
  'Tasks',
  'Settings',
  'Support',
];

describe('AppRail (workspace app switcher)', () => {
  it('renders a labelled navigation landmark', () => {
    pathname.value = '/mail/Inbox';
    render(<AppRail />);
    expect(screen.getByRole('navigation', { name: 'Workspace modules' })).toBeInTheDocument();
  });

  it('renders every module as an accessible link to its route', () => {
    pathname.value = '/mail/Inbox';
    render(<AppRail />);
    for (const label of MODULES) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Mail' })).toHaveAttribute('href', '/mail/Inbox');
    expect(screen.getByRole('link', { name: 'Tasks' })).toHaveAttribute('href', '/mail/tasks');
    expect(screen.getByRole('link', { name: 'WhatsApp CRM' })).toHaveAttribute('href', '/mail/crm');
    expect(screen.getByRole('link', { name: 'Support' })).toHaveAttribute('href', '/mail/support');
  });

  it('does not render the retired Team inbox and Contacts modules', () => {
    pathname.value = '/mail/Inbox';
    render(<AppRail />);
    expect(screen.queryByRole('link', { name: 'Team inbox' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Contacts' })).not.toBeInTheDocument();
  });

  it('marks Mail active on a system-folder route', () => {
    pathname.value = '/mail/Sent';
    render(<AppRail />);
    expect(screen.getByRole('link', { name: 'Mail' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Calendar' })).not.toHaveAttribute('aria-current');
  });

  it('marks Mail active on a thread route but not the module routes', () => {
    pathname.value = '/mail/thread/abc123';
    render(<AppRail />);
    expect(screen.getByRole('link', { name: 'Mail' })).toHaveAttribute('aria-current', 'page');
  });

  it('marks the current module active without lighting up Mail', () => {
    pathname.value = '/mail/calendar';
    render(<AppRail />);
    expect(screen.getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Mail' })).not.toHaveAttribute('aria-current');
  });

  it('marks the CRM active across its sub-routes', () => {
    pathname.value = '/mail/crm/inbox';
    render(<AppRail />);
    expect(screen.getByRole('link', { name: 'WhatsApp CRM' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Chats' })).not.toHaveAttribute('aria-current');
  });

  it('has no axe violations', async () => {
    pathname.value = '/mail/Inbox';
    const { container } = render(<AppRail />);
    await expectNoA11yViolations(container);
  });
});
