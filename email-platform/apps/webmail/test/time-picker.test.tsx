import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TimePicker } from '@app/app/mail/calendar/time-picker';

describe('TimePicker', () => {
  it('renders the 12-hour label on the trigger', () => {
    render(<TimePicker value="07:30" onChange={vi.fn()} ariaLabel="Start time" />);
    expect(screen.getByLabelText('Start time')).toHaveTextContent('7:30 AM');
  });

  it('opens a list and selecting a time calls onChange with HH:MM', () => {
    const onChange = vi.fn();
    render(<TimePicker value="07:30" onChange={onChange} ariaLabel="Start time" />);
    fireEvent.click(screen.getByLabelText('Start time'));
    fireEvent.click(screen.getByText('9:15 AM'));
    expect(onChange).toHaveBeenCalledWith('09:15');
  });

  it('parses free text like "7:30 pm" into "19:30" on the entry input', () => {
    const onChange = vi.fn();
    render(<TimePicker value="07:30" onChange={onChange} ariaLabel="Start time" />);
    fireEvent.click(screen.getByLabelText('Start time'));
    const entry = screen.getByLabelText('Start time entry');
    fireEvent.change(entry, { target: { value: '7:30 pm' } });
    fireEvent.keyDown(entry, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('19:30');
  });

  it('ignores unparseable free text', () => {
    const onChange = vi.fn();
    render(<TimePicker value="07:30" onChange={onChange} ariaLabel="Start time" />);
    fireEvent.click(screen.getByLabelText('Start time'));
    const entry = screen.getByLabelText('Start time entry');
    fireEvent.change(entry, { target: { value: 'noon' } });
    fireEvent.keyDown(entry, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
  });
});
