import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const removeCalendarConnection = vi.fn(async () => ({ ok: true }));
vi.mock('@app/lib/calendar-connection-actions', () => ({
  removeCalendarConnection: (...args: unknown[]) => removeCalendarConnection(...(args as [])),
}));

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { CalendarConnections } from '@app/app/mail/calendar/calendar-connections';
import type { CalendarConnectionVM, ProviderStatusVM } from '@app/app/mail/calendar/calendar-types';

const PROVIDERS: ProviderStatusVM[] = [
  { provider: 'google', label: 'Google Calendar', configured: true },
  { provider: 'outlook', label: 'Outlook Calendar', configured: false },
];

const CONNECTION: CalendarConnectionVM = {
  calendarId: 'ext:cxn-1',
  connectionId: 'cxn-1',
  provider: 'google',
  accountEmail: 'foo@gmail.com',
  displayName: 'Google Calendar · foo@gmail.com',
  color: 'highlight',
  status: 'connected',
};

describe('CalendarConnections', () => {
  beforeEach(() => {
    removeCalendarConnection.mockClear();
    refresh.mockClear();
  });

  it('shows the empty state and an Add-calendar menu gated on provider config', async () => {
    render(
      <CalendarConnections
        connections={[]}
        providers={PROVIDERS}
        visibleIds={[]}
        onToggle={vi.fn()}
      />,
    );
    expect(
      screen.getByText('Connect Google or Outlook to see those events here.'),
    ).toBeInTheDocument();

    // Radix opens the menu on pointer-down (button 0), not a plain click.
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Add calendar' }), { button: 0 });

    // A configured provider is a real link into the OAuth connect route.
    const google = await screen.findByRole('menuitem', { name: /Connect Google Calendar/ });
    expect(google).toHaveAttribute('href', '/api/calendar/connect/google');

    // An unconfigured provider is present but disabled with a hint.
    const outlook = screen.getByRole('menuitem', { name: /Outlook Calendar/ });
    expect(outlook).not.toHaveAttribute('href');
    expect(outlook).toHaveTextContent('Set up credentials');
  });

  it('lists a connected calendar and disconnects it via the action', async () => {
    const onToggle = vi.fn();
    render(
      <CalendarConnections
        connections={[CONNECTION]}
        providers={PROVIDERS}
        visibleIds={['ext:cxn-1']}
        onToggle={onToggle}
      />,
    );
    expect(screen.getByText('Google Calendar · foo@gmail.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: /Toggle Google Calendar/ }));
    expect(onToggle).toHaveBeenCalledWith('ext:cxn-1');

    fireEvent.click(screen.getByRole('button', { name: /Disconnect Google Calendar/ }));
    await waitFor(() => expect(removeCalendarConnection).toHaveBeenCalledWith('cxn-1'));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('flags a connection whose last sync failed', () => {
    render(
      <CalendarConnections
        connections={[{ ...CONNECTION, status: 'error', error: 'token expired' }]}
        providers={PROVIDERS}
        visibleIds={[]}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getByLabelText(/Sync error: token expired/)).toBeInTheDocument();
  });
});
