import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { HuddleRosterButton } from '@app/app/mail/chats/huddle/huddle-roster';
import type { HuddleParticipantView } from '@app/app/mail/chats/huddle/use-huddle';

const participant = (email: string, isSelf = false): HuddleParticipantView => ({
  email,
  muted: false,
  video: false,
  screensharing: false,
  isSelf,
});

const ORG = [
  { email: 'sam@acme.com', name: 'Sam Lee' },
  { email: 'alex@acme.com', name: 'Alex Smith' },
  { email: 'jane@acme.com', name: 'Jane D' },
];

describe('HuddleRosterButton — roster + ring (Stage 2)', () => {
  it('click pins the popover open with the participant list', () => {
    render(
      <HuddleRosterButton
        participants={[participant('me@acme.com', true), participant('sam@acme.com')]}
        speakingEmails={new Set()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show participants' }));
    expect(screen.getByText(/In this huddle · 2/)).toBeInTheDocument();
    expect(screen.getByText(/Me \(you\)/i)).toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();
  });

  it('hides the ring section when onRing is not provided (DM huddles)', () => {
    render(
      <HuddleRosterButton
        participants={[participant('me@acme.com', true)]}
        speakingEmails={new Set()}
        orgUsers={ORG}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show participants' }));
    expect(screen.queryByLabelText('Search people to ring')).not.toBeInTheDocument();
  });

  it('search filters org members and excludes people already in the huddle', () => {
    render(
      <HuddleRosterButton
        participants={[participant('me@acme.com', true), participant('sam@acme.com')]}
        speakingEmails={new Set()}
        orgUsers={ORG}
        onRing={async () => true}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show participants' }));
    // Sam is already in the huddle — only Alex + Jane are offered.
    expect(screen.queryByRole('button', { name: 'Ring Sam Lee' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ring Alex Smith' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ring Jane D' })).toBeInTheDocument();
    // Search narrows to Alex.
    fireEvent.change(screen.getByLabelText('Search people to ring'), {
      target: { value: 'alex' },
    });
    expect(screen.getByRole('button', { name: 'Ring Alex Smith' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ring Jane D' })).not.toBeInTheDocument();
  });

  it('ringing calls onRing with the email and settles the button to Rung', async () => {
    const onRing = vi.fn(async () => true);
    render(
      <HuddleRosterButton
        participants={[participant('me@acme.com', true)]}
        speakingEmails={new Set()}
        orgUsers={ORG}
        onRing={onRing}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show participants' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ring Alex Smith' }));
    expect(onRing).toHaveBeenCalledWith('alex@acme.com');
    await waitFor(() => expect(screen.getByText('Rung')).toBeInTheDocument());
    // A delivered ring cannot be re-fired.
    expect(screen.getByRole('button', { name: 'Ring Alex Smith' })).toBeDisabled();
  });

  it('a failed ring offers a Retry', async () => {
    const onRing = vi.fn(async () => false);
    render(
      <HuddleRosterButton
        participants={[participant('me@acme.com', true)]}
        speakingEmails={new Set()}
        orgUsers={ORG}
        onRing={onRing}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show participants' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ring Jane D' }));
    await waitFor(() => expect(screen.getByText('Retry')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Ring Jane D' })).toBeEnabled();
  });
});
