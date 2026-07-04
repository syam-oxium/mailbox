import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

vi.mock('next/navigation', () => ({ usePathname: () => '/quarantine' }));

import { AdminNav } from '@app/components/admin-nav';

describe('AdminNav (UI-SHELL / UI-IA)', () => {
  it('renders a single primary navigation landmark', () => {
    render(<AdminNav />);
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
  });

  it('marks the current section with aria-current=page', () => {
    render(<AdminNav />);
    expect(screen.getByRole('link', { name: /Quarantine/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: /Dashboard/ })).not.toHaveAttribute('aria-current');
  });

  it('exposes all admin sections as links', () => {
    render(<AdminNav />);
    for (const label of [
      'Dashboard',
      'Users',
      'Organisation',
      'Domains',
      'Security',
      'Compliance',
      'Audit log',
    ]) {
      expect(screen.getByRole('link', { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  it('has no axe violations', async () => {
    const { container } = render(<AdminNav />);
    await expectNoA11yViolations(container);
  });
});
