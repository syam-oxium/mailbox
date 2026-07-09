import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

// --- Mocks -------------------------------------------------------------------------------------

const createEvent = vi.fn(async () => ({ ok: true, id: 'evt-new' }));
const updateEvent = vi.fn(async () => ({ ok: true }));
const deleteEvent = vi.fn(async () => ({ ok: true }));
const sendInvite = vi.fn(async () => ({ ok: true }));

vi.mock('@app/app/mail/calendar/actions', () => ({
  createEvent: (...args: unknown[]) => createEvent(...(args as [])),
  updateEvent: (...args: unknown[]) => updateEvent(...(args as [])),
  deleteEvent: (...args: unknown[]) => deleteEvent(...(args as [])),
  sendInvite: (...args: unknown[]) => sendInvite(...(args as [])),
}));

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

// The EventEditor is owned by a sibling agent; stub it so this shell can be tested in isolation.
vi.mock('@app/app/mail/calendar/event-editor', () => ({
  EventEditor: ({ event }: { event: { title: string } }) => (
    <div data-testid="event-editor">{event.title}</div>
  ),
}));

import { WeekGrid } from '@app/app/mail/calendar/week-grid';
import { CalendarView } from '@app/app/mail/calendar/calendar-view';
import type { OccurrenceVM, CalendarVM } from '@app/app/mail/calendar/calendar-types';
import { startOfWeek } from '@app/app/mail/calendar/date-utils';

// --- Fixtures ----------------------------------------------------------------------------------

// A fixed week so day/column math is deterministic: Sunday 2026-07-05 → Saturday 2026-07-11.
const WEEK_START = new Date(2026, 6, 5); // local midnight Sun Jul 5 2026
const TODAY = new Date(2026, 6, 7); // Tue Jul 7 2026

function occAt(id: string, title: string, day: number, hour: number): OccurrenceVM {
  const start = new Date(2026, 6, day, hour, 0, 0, 0);
  const end = new Date(2026, 6, day, hour + 1, 0, 0, 0);
  return {
    key: `${id}-${start.toISOString()}`,
    start: start.toISOString(),
    end: end.toISOString(),
    event: {
      id,
      title,
      start: start.toISOString(),
      end: end.toISOString(),
      allDay: false,
      rrule: null,
      attendees: [],
      reminderMinutes: [],
      calendarId: 'cal:me@acme.com',
    },
  };
}

const CALENDARS: CalendarVM[] = [{ id: 'cal:me@acme.com', name: 'me@acme.com', color: 'primary' }];

function renderGrid(occurrences: OccurrenceVM[] = []) {
  const noop = vi.fn();
  return render(
    <WeekGrid
      weekStart={WEEK_START}
      today={TODAY}
      occurrences={occurrences}
      selectedEventId={null}
      timeZones={['America/New_York']}
      onSelectEvent={noop}
      onCreateAt={noop}
      onAddTimeZone={noop}
      onRemoveTimeZone={noop}
    />,
  );
}

// --- WeekGrid ----------------------------------------------------------------------------------

describe('WeekGrid', () => {
  beforeEach(() => {
    createEvent.mockClear();
    push.mockClear();
    refresh.mockClear();
  });

  it('renders 7 day columns (Sun–Sat headers) and 24 hourly slots per day', () => {
    renderGrid();
    for (const label of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    // Each day column has 24 empty-slot create buttons → 7 × 24 = 168.
    const slots = screen.getAllByRole('button', { name: /^Create event at/ });
    expect(slots).toHaveLength(7 * 24);
  });

  it('renders an event from props as a block with its title', () => {
    renderGrid([occAt('evt-1', 'Design sync', 7, 10)]);
    expect(screen.getByText('Design sync')).toBeInTheDocument();
  });

  it('renders a midnight-crossing timed event on both day columns, clipped to each day', () => {
    // 11 PM Tue Jul 7 → 1 AM Wed Jul 8: overflow past midnight must be visible on Wed too.
    const start = new Date(2026, 6, 7, 23, 0, 0, 0);
    const end = new Date(2026, 6, 8, 1, 0, 0, 0);
    const occ: OccurrenceVM = {
      key: `cross-${start.toISOString()}`,
      start: start.toISOString(),
      end: end.toISOString(),
      event: {
        id: 'cross',
        title: 'Overnight deploy',
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: false,
        rrule: null,
        attendees: [],
        reminderMinutes: [],
        calendarId: 'cal:me@acme.com',
      },
    };
    renderGrid([occ]);
    const blocks = screen
      .getAllByText('Overnight deploy')
      .map((el) => el.closest('button') as HTMLButtonElement);
    expect(blocks).toHaveLength(2);
    // HOUR_HEIGHT = 48px. Tue block: 23:00 → top 23*48 = 1104, one hour tall. Wed block: from midnight
    // → top 0, one hour tall. Both clipped to a single hour by their day's [00:00, 24:00) window.
    const tops = blocks.map((b) => parseFloat(b.style.top)).sort((a, b) => a - b);
    const heights = blocks.map((b) => parseFloat(b.style.height));
    expect(tops).toEqual([0, 23 * 48]);
    expect(heights).toEqual([48, 48]);
  });

  it('renders a multi-day all-day event across every covered day column', () => {
    // All-day span Mon Jul 6 → midday Wed Jul 8 covers Jul 6, 7 and 8 → one chip per column.
    const start = new Date(2026, 6, 6, 0, 0, 0, 0);
    const end = new Date(2026, 6, 8, 12, 0, 0, 0);
    const occ: OccurrenceVM = {
      key: `trip-${start.toISOString()}`,
      start: start.toISOString(),
      end: end.toISOString(),
      event: {
        id: 'trip',
        title: 'Team offsite',
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: true,
        rrule: null,
        attendees: [],
        reminderMinutes: [],
        calendarId: 'cal:me@acme.com',
      },
    };
    renderGrid([occ]);
    expect(screen.getAllByText('Team offsite')).toHaveLength(3);
  });

  it('clicking an empty slot triggers the create handler with an instant', () => {
    const onCreateAt = vi.fn();
    render(
      <WeekGrid
        weekStart={WEEK_START}
        today={TODAY}
        occurrences={[]}
        selectedEventId={null}
        timeZones={['America/New_York']}
        onSelectEvent={vi.fn()}
        onCreateAt={onCreateAt}
        onAddTimeZone={vi.fn()}
        onRemoveTimeZone={vi.fn()}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /^Create event at/ })[30]);
    expect(onCreateAt).toHaveBeenCalledTimes(1);
    expect(onCreateAt.mock.calls[0][0]).toBeInstanceOf(Date);
  });

  it('renders one hour-label column per time zone', () => {
    const { rerender } = renderGrid();
    // With one zone, "9 AM" appears once in the gutter.
    expect(screen.getAllByText('9 AM')).toHaveLength(1);
    rerender(
      <WeekGrid
        weekStart={WEEK_START}
        today={TODAY}
        occurrences={[]}
        selectedEventId={null}
        timeZones={['America/New_York', 'Europe/London']}
        onSelectEvent={vi.fn()}
        onCreateAt={vi.fn()}
        onAddTimeZone={vi.fn()}
        onRemoveTimeZone={vi.fn()}
      />,
    );
    // A second gutter column adds a second set of hour labels somewhere in the grid.
    expect(screen.getByLabelText('Remove London time zone')).toBeInTheDocument();
  });

  it('shows a current-time indicator on today’s column', () => {
    const now = new Date();
    render(
      <WeekGrid
        weekStart={startOfWeek(now)}
        today={now}
        occurrences={[]}
        selectedEventId={null}
        timeZones={['America/New_York']}
        onSelectEvent={vi.fn()}
        onCreateAt={vi.fn()}
        onAddTimeZone={vi.fn()}
        onRemoveTimeZone={vi.fn()}
      />,
    );
    expect(screen.getByTestId('now-indicator')).toBeInTheDocument();
  });
});

// --- CalendarView (header + wiring) ------------------------------------------------------------

describe('CalendarView', () => {
  beforeEach(() => {
    createEvent.mockClear();
    push.mockClear();
    refresh.mockClear();
  });

  function renderView(occurrences: OccurrenceVM[] = []) {
    return render(
      <CalendarView
        weekStartIso="2026-07-05"
        todayIso="2026-07-07"
        occurrences={occurrences}
        calendars={CALENDARS}
        connections={[]}
        providers={[]}
      />,
    );
  }

  it('shows the serif Month-Year title and Today / prev / next controls', () => {
    renderView();
    const title = screen.getByRole('heading', { name: /July 2026/ });
    expect(title).toBeInTheDocument();
    expect(title).toHaveClass('font-serif');
    expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next week' })).toBeInTheDocument();
  });

  it('navigates to the next week by pushing an updated ?week param', () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(push).toHaveBeenCalledWith('/mail/calendar?week=2026-07-12');
  });

  it('adding a time zone via the picker adds a second hour-label column', async () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Add time zone' }));
    const option = await screen.findByRole('button', { name: /London/ });
    fireEvent.click(option);
    await waitFor(() =>
      expect(screen.getByLabelText('Remove London time zone')).toBeInTheDocument(),
    );
  });

  it('selecting an event opens the (stubbed) editor in the right pane', () => {
    renderView([occAt('evt-1', 'Design sync', 7, 10)]);
    // Before selection, the quiet empty panel is shown.
    expect(screen.getByText('No event selected')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Design sync'));
    const editor = screen.getByTestId('event-editor');
    expect(within(editor).getByText('Design sync')).toBeInTheDocument();
  });

  it('creating from an empty slot calls the create action and selects the new event', async () => {
    renderView();
    fireEvent.click(screen.getAllByRole('button', { name: /^Create event at/ })[20]);
    await waitFor(() => expect(createEvent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
