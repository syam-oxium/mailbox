import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EventEditor, type EventVM } from '@app/app/mail/calendar/event-editor';

function makeEvent(overrides: Partial<EventVM> = {}): EventVM {
  return {
    id: 'evt-1',
    title: 'Standup',
    start: '2026-07-06T09:00:00.000Z',
    end: '2026-07-06T09:30:00.000Z',
    allDay: false,
    location: '',
    description: '',
    rrule: null,
    attendees: [],
    reminderMinutes: [10],
    calendarId: 'cal:me',
    ...overrides,
  };
}

const noopProps = {
  timeZones: ['UTC', 'America/New_York'],
  onSave: vi.fn(),
  onDelete: vi.fn(),
  onClose: vi.fn(),
  onSendInvite: vi.fn(),
};

describe('EventEditor', () => {
  it('renders the title, time/date pickers and participants section', () => {
    render(<EventEditor event={makeEvent()} {...noopProps} />);
    expect(screen.getByLabelText('Event title')).toHaveValue('Standup');
    expect(screen.getByLabelText('Start time')).toBeInTheDocument();
    expect(screen.getByLabelText('End time')).toBeInTheDocument();
    expect(screen.getByLabelText('Event date')).toBeInTheDocument();
    expect(screen.getByLabelText('Add participant')).toBeInTheDocument();
  });

  it('uses the custom pickers — no native date/time inputs remain', () => {
    const { container } = render(<EventEditor event={makeEvent()} {...noopProps} />);
    expect(container.querySelector('input[type="date"]')).toBeNull();
    expect(container.querySelector('input[type="time"]')).toBeNull();
    // The pickers expose their triggers as buttons carrying the field aria-labels.
    expect(screen.getByLabelText('Start time').tagName).toBe('BUTTON');
    expect(screen.getByLabelText('Event date').tagName).toBe('BUTTON');
  });

  it('saves the title on blur for a non-recurring event', () => {
    const onSave = vi.fn();
    render(<EventEditor event={makeEvent()} {...noopProps} onSave={onSave} />);
    const title = screen.getByLabelText('Event title');
    fireEvent.change(title, { target: { value: 'Weekly sync' } });
    fireEvent.blur(title);
    expect(onSave).toHaveBeenCalledWith({ title: 'Weekly sync' });
  });

  it('does not save when the title is unchanged', () => {
    const onSave = vi.fn();
    render(<EventEditor event={makeEvent()} {...noopProps} onSave={onSave} />);
    fireEvent.blur(screen.getByLabelText('Event title'));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('deletes directly for a non-recurring event', () => {
    const onDelete = vi.fn();
    render(<EventEditor event={makeEvent()} {...noopProps} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    expect(onDelete).toHaveBeenCalledWith();
  });

  it('prompts a scope dialog on save for a recurring event and forwards the chosen scope', () => {
    const onSave = vi.fn();
    render(
      <EventEditor
        event={makeEvent({ rrule: 'FREQ=WEEKLY;BYDAY=MO' })}
        {...noopProps}
        onSave={onSave}
      />,
    );
    const title = screen.getByLabelText('Event title');
    fireEvent.change(title, { target: { value: 'Renamed' } });
    fireEvent.blur(title);

    // The dialog appears instead of an immediate save.
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'All events' }));
    expect(onSave).toHaveBeenCalledWith({ title: 'Renamed' }, 'all');
  });

  it('forwards "single" scope when deleting a recurring event as this-occurrence', () => {
    const onDelete = vi.fn();
    render(
      <EventEditor
        event={makeEvent({ rrule: 'FREQ=WEEKLY' })}
        {...noopProps}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'This event' }));
    expect(onDelete).toHaveBeenCalledWith('single');
  });

  it('shows a repeat summary when the event has an rrule', () => {
    render(<EventEditor event={makeEvent({ rrule: 'FREQ=WEEKLY;BYDAY=MO,WE' })} {...noopProps} />);
    expect(screen.getByText('Weekly on Mon, Wed')).toBeInTheDocument();
  });

  it('shows Send invite only when there are participants', () => {
    const { rerender } = render(<EventEditor event={makeEvent()} {...noopProps} />);
    expect(screen.queryByRole('button', { name: /Send invite/ })).toBeNull();
    rerender(
      <EventEditor
        event={makeEvent({ attendees: [{ email: 'a@b.com', partstat: 'NEEDS-ACTION' }] })}
        {...noopProps}
      />,
    );
    expect(screen.getByRole('button', { name: /Send invite/ })).toBeInTheDocument();
  });

  it('invokes onClose from the close button', () => {
    const onClose = vi.fn();
    render(<EventEditor event={makeEvent()} {...noopProps} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalled();
  });
});
