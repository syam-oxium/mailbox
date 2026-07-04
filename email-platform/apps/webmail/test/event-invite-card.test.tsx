import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ActionResult } from '@app/lib/action-types';

const respondToInvite = vi.fn(async (): Promise<ActionResult> => ({ ok: true }));
vi.mock('@app/lib/calendar-invite-actions', () => ({
  respondToInvite: (...args: unknown[]) => respondToInvite(...(args as [])),
}));

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { EventInviteCard } from '@app/components/event-invite-card';
import type { CalendarInviteVM } from '@app/lib/calendar-invite';

function invite(overrides: Partial<CalendarInviteVM> = {}): CalendarInviteVM {
  return {
    attachmentId: 'att_1',
    method: 'REQUEST',
    uid: 'evt@google.com',
    title: 'JaisPro & Oxium',
    startIso: '2026-07-04T05:30:00.000Z',
    endIso: '2026-07-04T06:00:00.000Z',
    allDay: false,
    location: 'https://meet.google.com/puw-abft-xob',
    meetingLink: 'https://meet.google.com/puw-abft-xob',
    notes: 'Quarterly sync.',
    organizer: { email: 'aryan@jaispro.com', name: 'Aryan Kumar' },
    guests: [
      {
        email: 'aryan@jaispro.com',
        name: 'Aryan Kumar',
        partstat: 'ACCEPTED',
        isOrganizer: true,
        isYou: false,
      },
      {
        email: 'me@acme.com',
        partstat: 'NEEDS-ACTION',
        isOrganizer: false,
        isYou: true,
      },
    ],
    expired: false,
    yourResponse: 'NEEDS-ACTION',
    ...overrides,
  };
}

describe('EventInviteCard', () => {
  beforeEach(() => {
    respondToInvite.mockClear();
    refresh.mockClear();
  });

  it('renders the event, guests, meeting link and RSVP controls', () => {
    render(<EventInviteCard messageId="msg_1" invite={invite()} />);
    expect(screen.getByText('JaisPro & Oxium')).toBeInTheDocument();
    expect(screen.getByText(/Aryan Kumar invites you/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Join meeting/ })).toHaveAttribute(
      'href',
      'https://meet.google.com/puw-abft-xob',
    );
    expect(screen.getByText('2 guests')).toBeInTheDocument();
    for (const label of ['Yes', 'Maybe', 'No']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
  });

  it('RSVPs via the server action and refreshes on success', async () => {
    render(<EventInviteCard messageId="msg_1" invite={invite()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(respondToInvite).toHaveBeenCalledWith('msg_1', 'att_1', 'yes'));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    // Optimistic highlight on the chosen option.
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reverts the optimistic choice when the action fails', async () => {
    respondToInvite.mockResolvedValueOnce({
      ok: false,
      message: 'Please sign in.',
    } as ActionResult);
    render(<EventInviteCard messageId="msg_1" invite={invite()} />);
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    await waitFor(() => expect(screen.getByText('Please sign in.')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'No' })).toHaveAttribute('aria-pressed', 'false');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('hides RSVP controls and shows a banner for an expired event', () => {
    render(
      <EventInviteCard
        messageId="msg_1"
        invite={invite({ expired: true, yourResponse: 'ACCEPTED' })}
      />,
    );
    expect(screen.getByText('This event has ended')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yes' })).not.toBeInTheDocument();
    expect(screen.getByText(/You responded:/)).toBeInTheDocument();
  });
});
