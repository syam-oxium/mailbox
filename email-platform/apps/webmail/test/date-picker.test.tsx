import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DatePicker } from '@app/app/mail/calendar/date-picker';

describe('DatePicker', () => {
  it('renders the human-formatted date on the trigger', () => {
    render(<DatePicker value="2026-06-29" onChange={vi.fn()} ariaLabel="Event date" />);
    const trigger = screen.getByLabelText('Event date');
    expect(trigger).toHaveTextContent('Mon, 29 Jun 2026');
  });

  it('opens the calendar showing the selected value month', () => {
    render(<DatePicker value="2026-06-29" onChange={vi.fn()} ariaLabel="Event date" />);
    fireEvent.click(screen.getByLabelText('Event date'));
    expect(screen.getByText('June 2026')).toBeInTheDocument();
  });

  it('selecting a day calls onChange with the YYYY-MM-DD and closes', () => {
    const onChange = vi.fn();
    render(<DatePicker value="2026-06-29" onChange={onChange} ariaLabel="Event date" />);
    fireEvent.click(screen.getByLabelText('Event date'));
    fireEvent.click(screen.getByLabelText('Monday, June 15, 2026'));
    expect(onChange).toHaveBeenCalledWith('2026-06-15');
    expect(screen.queryByText('June 2026')).toBeNull();
  });

  it('pages the displayed month with the chevrons without changing the value', () => {
    const onChange = vi.fn();
    render(<DatePicker value="2026-06-29" onChange={onChange} ariaLabel="Event date" />);
    fireEvent.click(screen.getByLabelText('Event date'));
    fireEvent.click(screen.getByLabelText('Next month'));
    expect(screen.getByText('July 2026')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Previous month'));
    fireEvent.click(screen.getByLabelText('Previous month'));
    expect(screen.getByText('May 2026')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
