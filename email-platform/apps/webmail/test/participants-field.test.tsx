import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ParticipantsField, isValidEmail } from '@app/app/mail/calendar/participants-field';

describe('isValidEmail', () => {
  it('accepts well-formed addresses and rejects malformed ones', () => {
    expect(isValidEmail('sam@acme.com')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('sam@')).toBe(false);
  });
});

describe('ParticipantsField', () => {
  it('adds a valid email on Enter', () => {
    const onChange = vi.fn();
    render(<ParticipantsField attendees={[]} onChange={onChange} />);
    const input = screen.getByLabelText('Add participant');
    fireEvent.change(input, { target: { value: 'sam@acme.com' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith([{ email: 'sam@acme.com', partstat: 'NEEDS-ACTION' }]);
  });

  it('rejects a malformed email and surfaces an error', () => {
    const onChange = vi.fn();
    render(<ParticipantsField attendees={[]} onChange={onChange} />);
    const input = screen.getByLabelText('Add participant');
    fireEvent.change(input, { target: { value: 'nope' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('removes an attendee', () => {
    const onChange = vi.fn();
    render(
      <ParticipantsField
        attendees={[{ email: 'sam@acme.com', partstat: 'NEEDS-ACTION' }]}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByLabelText('Remove sam@acme.com'));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('marks the organizer and does not offer a remove button for them', () => {
    render(
      <ParticipantsField
        attendees={[{ email: 'boss@acme.com', partstat: 'ACCEPTED' }]}
        organizer="boss@acme.com"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Organizer')).toBeInTheDocument();
    expect(screen.queryByLabelText('Remove boss@acme.com')).toBeNull();
  });
});
