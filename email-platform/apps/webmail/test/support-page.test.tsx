import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import SupportPage from '@app/app/mail/support/page';
import { expectNoA11yViolations } from './axe';

describe('SupportPage (Support/Help module)', () => {
  it('renders the page title and key help sections', () => {
    render(<SupportPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Support' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Help topics' })).toBeInTheDocument();
    for (const topic of [
      'Getting started',
      'Sending mail',
      'Folders & labels',
      'Signatures',
      'Security',
    ]) {
      expect(screen.getByRole('heading', { name: new RegExp(topic) })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { name: /Keyboard shortcuts/ })).toBeInTheDocument();
  });

  it('offers a mailto contact link for support', () => {
    render(<SupportPage />);
    const link = screen.getByRole('link', { name: /support@email-platform\.app/ });
    expect(link).toHaveAttribute('href', 'mailto:support@email-platform.app');
  });

  it('has no axe violations', async () => {
    const { container } = render(<SupportPage />);
    await expectNoA11yViolations(container);
  });
});
