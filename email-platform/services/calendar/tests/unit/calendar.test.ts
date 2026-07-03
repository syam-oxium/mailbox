import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import {
  createCalendar,
  expandOccurrences,
  parseRRule,
  serializeICalendar,
  parseICalendar,
  findFreeSlots,
} from '../../src/index';

const iso = (s: string) => new Date(s);

describe('calendar / recurrence (SYS-CAL-001)', () => {
  it('expands a weekly BYDAY rule with COUNT', () => {
    const rule = parseRRule('RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4');
    const occ = expandOccurrences(
      { start: iso('2026-01-05T09:00:00Z'), rule }, // Monday
      iso('2026-01-01T00:00:00Z'),
      iso('2026-03-01T00:00:00Z'),
    );
    expect(occ).toHaveLength(4);
    expect(occ[0]?.toISOString()).toBe('2026-01-05T09:00:00.000Z');
    expect(occ[1]?.toISOString()).toBe('2026-01-07T09:00:00.000Z');
  });

  it('honors EXDATE exceptions', () => {
    const rule = parseRRule('RRULE:FREQ=DAILY;COUNT=5');
    const occ = expandOccurrences(
      {
        start: iso('2026-01-01T10:00:00Z'),
        rule,
        exDates: [iso('2026-01-03T10:00:00Z')],
      },
      iso('2026-01-01T00:00:00Z'),
      iso('2026-01-10T00:00:00Z'),
    );
    expect(occ.map((d) => d.toISOString())).not.toContain('2026-01-03T10:00:00.000Z');
    expect(occ).toHaveLength(4);
  });

  it('crosses a DST boundary keeping the UTC instant stable', () => {
    const rule = parseRRule('RRULE:FREQ=WEEKLY;COUNT=4');
    const occ = expandOccurrences(
      { start: iso('2026-03-01T12:00:00Z'), rule },
      iso('2026-03-01T00:00:00Z'),
      iso('2026-04-01T00:00:00Z'),
    );
    // US DST starts 2026-03-08; the stored UTC hour must not drift.
    for (const d of occ) expect(d.getUTCHours()).toBe(12);
  });
});

describe('calendar / iCalendar round-trip (SYS-CAL-002/008)', () => {
  it('serializes and re-parses a VEVENT with attendees and RRULE', () => {
    const ics = serializeICalendar(
      {
        uid: 'evt-1@x',
        summary: 'Sprint planning; q1',
        start: iso('2026-01-05T09:00:00Z'),
        end: iso('2026-01-05T10:00:00Z'),
        organizer: 'me@acme.com',
        attendees: [{ email: 'a@acme.com', partstat: 'NEEDS-ACTION' }],
        rrule: 'FREQ=WEEKLY;COUNT=3',
      },
      'REQUEST',
    );
    expect(ics).toContain('METHOD:REQUEST');
    const { event, method } = parseICalendar(ics);
    expect(method).toBe('REQUEST');
    expect(event.uid).toBe('evt-1@x');
    expect(event.summary).toBe('Sprint planning; q1');
    expect(event.attendees?.[0]?.email).toBe('a@acme.com');
    expect(event.rrule).toContain('FREQ=WEEKLY');
  });
});

describe('calendar / invitations + RSVP (SYS-CAL-002)', () => {
  it('sends a REQUEST and tracks an RSVP reply', async () => {
    const { service, imip } = createCalendar();
    const event = await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Review',
      start: iso('2026-02-01T09:00:00Z'),
      end: iso('2026-02-01T10:00:00Z'),
      attendees: ['guest@acme.com'],
    });
    await service.invite(event.id);
    expect(imip.messages.some((m) => m.method === 'REQUEST')).toBe(true);

    const updated = await service.rsvp(event.id, 'guest@acme.com', 'ACCEPTED');
    expect(updated.attendees[0]?.partstat).toBe('ACCEPTED');
    expect(imip.messages.some((m) => m.method === 'REPLY')).toBe(true);
  });
});

describe('calendar / free-busy + scheduling (SYS-CAL-003)', () => {
  it('finds a free slot avoiding busy intervals', () => {
    const busy = [{ start: iso('2026-02-01T09:00:00Z'), end: iso('2026-02-01T10:00:00Z') }];
    const slots = findFreeSlots(
      busy,
      iso('2026-02-01T09:00:00Z'),
      iso('2026-02-01T12:00:00Z'),
      60 * 60 * 1000,
      60 * 60 * 1000,
    );
    expect(slots[0]?.start.toISOString()).toBe('2026-02-01T10:00:00.000Z');
  });
});

describe('calendar / resource booking (SYS-CAL-005)', () => {
  it('prevents double-booking a resource atomically', async () => {
    const { service } = createCalendar();
    await service.registerResource({ id: 'room-1', name: 'Boardroom', capacity: 10 });

    await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Meeting A',
      start: iso('2026-02-01T09:00:00Z'),
      end: iso('2026-02-01T10:00:00Z'),
      resourceId: 'room-1',
    });

    await expect(
      service.createEvent({
        calendarId: 'cal-me',
        organizer: 'other@acme.com',
        summary: 'Meeting B',
        start: iso('2026-02-01T09:30:00Z'),
        end: iso('2026-02-01T10:30:00Z'),
        resourceId: 'room-1',
      }),
    ).rejects.toThrow(/already booked/);
  });
});

describe('calendar / delegation (SYS-CAL-004)', () => {
  it('enforces permission levels for sharing actions', async () => {
    const { service } = createCalendar();
    // A non-owner without grants cannot share.
    await expect(
      service.share('stranger@acme.com', 'cal-me', 'me@acme.com', {
        userId: 'x@acme.com',
        permission: 'read',
      }),
    ).rejects.toThrow();
    // The owner can.
    await service.share('me@acme.com', 'cal-me', 'me@acme.com', {
      userId: 'pa@acme.com',
      permission: 'write',
    });
    expect(await service.permissionFor('cal-me', 'me@acme.com', 'pa@acme.com')).toBe('write');
  });
});

describe('calendar / reminders (SYS-CAL-007)', () => {
  it('fires due reminders across channels', async () => {
    const clock = new FakeClock(iso('2026-02-01T08:00:00Z'));
    const { service, notifications } = createCalendar({ clock });
    await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Standup',
      start: iso('2026-02-01T09:00:00Z'),
      end: iso('2026-02-01T09:15:00Z'),
      reminderMinutes: [10],
    });

    expect(await service.fireDueReminders()).toBe(0); // 08:00, reminder at 08:50
    clock.advance(55 * 60 * 1000); // 08:55
    expect(await service.fireDueReminders(['email', 'in_app', 'push'])).toBe(1);
    expect(notifications.sent).toHaveLength(3);
  });
});
