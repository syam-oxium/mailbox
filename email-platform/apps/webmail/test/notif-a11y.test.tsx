import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NotificationCenter } from '@app/app/mail/settings/notification-center';
import { SessionTimeoutWarning } from '@app/components/session-timeout';
import { Field, RouteHeading } from '@app/components/a11y-forms';
import { expectNoA11yViolations } from './axe';

const items = [
  { id: '1', message: 'New assignment', urgent: true, at: '2026-06-29T10:00:00Z' },
  { id: '2', message: 'Newsletter', urgent: false, at: '2026-06-29T09:00:00Z' },
];

describe('NotificationCenter (UI-NOTIF-003 / UI-A11Y-082)', () => {
  it('mutes non-urgent notifications when the preference is set, keeps urgent', () => {
    const onPrefsChange = vi.fn();
    render(<NotificationCenter items={items} onPrefsChange={onPrefsChange} />);
    expect(screen.getByText('Newsletter')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Mute non-urgent notifications'));
    expect(onPrefsChange).toHaveBeenCalledWith(expect.objectContaining({ muteNonUrgent: true }));
    expect(screen.queryByText('Newsletter')).not.toBeInTheDocument();
    expect(screen.getByText('New assignment')).toBeInTheDocument();
  });
});

describe('SessionTimeoutWarning (UI-A11Y-032 / UI-A11Y-083)', () => {
  it('stays hidden until near expiry, then warns and offers to extend', () => {
    const onExtend = vi.fn();
    const { rerender } = render(
      <SessionTimeoutWarning secondsRemaining={600} onExtend={onExtend} />,
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    rerender(<SessionTimeoutWarning secondsRemaining={90} onExtend={onExtend} />);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('about to expire');
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(onExtend).toHaveBeenCalled();
  });
});

describe('Field (UI-A11Y-090/091)', () => {
  it('associates hint + error to the control via aria-describedby and aria-invalid', async () => {
    const { container } = render(
      <Field label="Email" hint="We never share it" error="Enter a valid email" required>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            autoComplete="email"
          />
        )}
      </Field>,
    );
    const input = screen.getByLabelText(/Email/);
    const describedBy = input.getAttribute('aria-describedby')!;
    expect(describedBy.split(' ').length).toBe(2);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('valid email');
    await expectNoA11yViolations(container);
  });
});

describe('RouteHeading (UI-A11Y-071)', () => {
  it('focuses the heading when the route key changes', () => {
    const { rerender } = render(<RouteHeading routeKey="/a">Inbox</RouteHeading>);
    const heading = screen.getByRole('heading', { name: 'Inbox' });
    expect(heading).toHaveFocus();
    rerender(<RouteHeading routeKey="/b">Sent</RouteHeading>);
    expect(screen.getByRole('heading', { name: 'Sent' })).toHaveFocus();
  });
});
