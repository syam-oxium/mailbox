import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from '@email-platform/ui';
import { LoadingState, ErrorState, EmptyState, OfflineNotice } from '@app/components/state-views';
import { expectNoA11yViolations } from './axe';

describe('State views (UI-STATE / UI-PRIN-006 / UI-A11Y-061)', () => {
  it('LoadingState exposes a busy status to assistive tech, not a bare spinner', async () => {
    const { container } = render(<LoadingState label="Loading messages" />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('Loading messages');
    await expectNoA11yViolations(container);
  });

  it('ErrorState is announced via role=alert, explains the problem, and offers an action', async () => {
    const { container } = render(
      <ErrorState
        title="Couldn’t load your inbox"
        detail="The mail service did not respond. Check your connection and try again."
        action={<Button>Retry</Button>}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t load your inbox');
    expect(alert).toHaveTextContent('try again');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('EmptyState provides a heading and a primary action (direction, not a dead end)', async () => {
    const { container } = render(
      <EmptyState
        title="No messages yet"
        description="When mail arrives it will show up here."
        action={<Button>Compose</Button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'No messages yet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Compose' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('OfflineNotice communicates queued actions via a polite live region', () => {
    render(<OfflineNotice queuedCount={3} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('3 action(s) are queued');
  });
});
