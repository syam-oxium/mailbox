import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActivityTimeline } from '@app/components/activity-timeline';
import { PresenceIndicator } from '@app/components/presence';
import { expectNoA11yViolations } from './axe';

describe('ActivityTimeline (UI-COLLAB-005)', () => {
  it('lists events in order with machine-readable timestamps', async () => {
    const { container } = render(
      <ActivityTimeline
        events={[
          { id: '1', actor: 'Ada', action: 'assigned to Alan', at: '2026-06-29T10:00:00Z' },
          {
            id: '2',
            actor: 'Alan',
            action: 'resolved the conversation',
            at: '2026-06-29T11:00:00Z',
          },
        ]}
      />,
    );
    const list = screen.getByRole('list', { name: 'Activity timeline' });
    expect(list).toBeInTheDocument();
    expect(container.querySelectorAll('time')[0]).toHaveAttribute('datetime');
    expect(screen.getByText('assigned to Alan')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});

describe('PresenceIndicator (UI-PRIN-002 / UI-QUEUE-003 / UI-A11Y-019)', () => {
  it('warns assertively when another agent is replying', () => {
    render(<PresenceIndicator viewers={['Ada', 'Alan']} replyingBy="Ada" />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveAttribute('aria-live', 'assertive');
    expect(alert).toHaveTextContent('Ada is replying');
  });

  it('shows a focusable viewers control (info available on focus, not hover-only)', () => {
    render(<PresenceIndicator viewers={['Ada', 'Alan']} />);
    expect(screen.getByRole('button', { name: '2 viewing this conversation' })).toBeInTheDocument();
  });
});
