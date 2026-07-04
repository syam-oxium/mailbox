import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeClock } from '@email-platform/testkit';
import {
  createCalendar,
  expandOccurrences,
  parseRRule,
  serializeICalendar,
  parseICalendar,
  findFreeSlots,
  FileCalendarRepo,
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

describe('calendar / optional event fields (SYS-CAL-001)', () => {
  it('passes through description, allDay and conferencing on create', async () => {
    const { service } = createCalendar();
    const event = await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Offsite',
      start: iso('2026-05-01T00:00:00Z'),
      end: iso('2026-05-02T00:00:00Z'),
      description: 'Annual planning day',
      allDay: true,
      conferencing: 'https://meet.example/offsite',
    });
    expect(event.description).toBe('Annual planning day');
    expect(event.allDay).toBe(true);
    expect(event.conferencing).toBe('https://meet.example/offsite');
  });
});

describe('calendar / updateEvent (SYS-CAL-001)', () => {
  it("scope 'all' edits the series in place and bumps sequence", async () => {
    const { service } = createCalendar();
    const event = await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Standup',
      start: iso('2026-01-05T09:00:00Z'),
      end: iso('2026-01-05T09:15:00Z'),
      rrule: 'FREQ=DAILY;COUNT=5',
    });

    const updated = await service.updateEvent(event.id, {
      summary: 'Daily sync',
      location: 'Room 2',
    });
    expect(updated.id).toBe(event.id);
    expect(updated.summary).toBe('Daily sync');
    expect(updated.location).toBe('Room 2');
    expect(updated.rrule).toContain('FREQ=DAILY'); // series preserved
    expect(updated.sequence).toBe(event.sequence + 1);

    // The whole series still expands (5 occurrences), all with the new summary.
    const occ = await service.occurrencesInRange(
      'cal-me',
      iso('2026-01-01T00:00:00Z'),
      iso('2026-01-31T00:00:00Z'),
    );
    expect(occ).toHaveLength(5);
    expect(occ.every((o) => o.event.summary === 'Daily sync')).toBe(true);
  });

  it("scope 'single' splits one occurrence into a non-recurring override", async () => {
    const { service } = createCalendar();
    const master = await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Standup',
      start: iso('2026-01-05T09:00:00Z'),
      end: iso('2026-01-05T09:15:00Z'),
      rrule: 'FREQ=DAILY;COUNT=5',
    });

    const override = await service.updateEvent(
      master.id,
      { summary: 'Standup (special)' },
      'single',
      iso('2026-01-07T09:00:00Z'),
    );
    expect(override.id).not.toBe(master.id);
    expect(override.rrule).toBeUndefined();
    expect(override.summary).toBe('Standup (special)');
    expect(override.start.toISOString()).toBe('2026-01-07T09:00:00.000Z');

    // Master gained an EXDATE for the split day; the other 4 remain unchanged.
    const reloadedMaster = await service.getEvent(master.id);
    expect(reloadedMaster.exDates.map((d) => d.toISOString())).toContain(
      '2026-01-07T09:00:00.000Z',
    );

    const occ = await service.occurrencesInRange(
      'cal-me',
      iso('2026-01-01T00:00:00Z'),
      iso('2026-01-31T00:00:00Z'),
    );
    // 4 from the series (07th removed) + 1 override on the 07th = 5 total.
    expect(occ).toHaveLength(5);
    const seventh = occ.filter((o) => o.start.toISOString() === '2026-01-07T09:00:00.000Z');
    expect(seventh).toHaveLength(1);
    expect(seventh[0]?.event.summary).toBe('Standup (special)');
  });

  it('requires occurrenceStart for a single-scope edit', async () => {
    const { service } = createCalendar();
    const master = await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Standup',
      start: iso('2026-01-05T09:00:00Z'),
      end: iso('2026-01-05T09:15:00Z'),
      rrule: 'FREQ=DAILY;COUNT=5',
    });
    await expect(service.updateEvent(master.id, { summary: 'x' }, 'single')).rejects.toThrow(
      /occurrenceStart/,
    );
  });
});

describe('calendar / deleteEvent scopes (SYS-CAL-001)', () => {
  it("scope 'single' excludes one occurrence; 'all' cancels the event", async () => {
    const { service } = createCalendar();
    const event = await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Standup',
      start: iso('2026-01-05T09:00:00Z'),
      end: iso('2026-01-05T09:15:00Z'),
      rrule: 'FREQ=DAILY;COUNT=5',
    });

    await service.deleteEvent('me@acme.com', event.id, 'single', iso('2026-01-06T09:00:00Z'));
    let occ = await service.occurrencesInRange(
      'cal-me',
      iso('2026-01-01T00:00:00Z'),
      iso('2026-01-31T00:00:00Z'),
    );
    expect(occ).toHaveLength(4);

    await service.deleteEvent('me@acme.com', event.id, 'all');
    occ = await service.occurrencesInRange(
      'cal-me',
      iso('2026-01-01T00:00:00Z'),
      iso('2026-01-31T00:00:00Z'),
    );
    expect(occ).toHaveLength(0);
  });
});

let calDirs: string[] = [];
let calSeq = 0;
function calTmpDir(): string {
  calSeq += 1;
  const d = join(tmpdir(), `ep-cal-${process.pid}-${calSeq}`);
  calDirs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of calDirs) await fs.rm(d, { recursive: true, force: true });
  calDirs = [];
});

describe('calendar / FileCalendarRepo round-trip', () => {
  it('persists an event with Date fields, rrule and attendees across instances', async () => {
    const dir = calTmpDir();
    const repo = new FileCalendarRepo(dir);
    const { service } = createCalendar({ repo });

    const created = await service.createEvent({
      calendarId: 'cal-me',
      organizer: 'me@acme.com',
      summary: 'Roadmap review',
      start: iso('2026-03-01T14:00:00Z'),
      end: iso('2026-03-01T15:00:00Z'),
      description: 'Q2 planning',
      allDay: false,
      conferencing: 'https://meet.example/roadmap',
      rrule: 'FREQ=WEEKLY;COUNT=3',
      attendees: ['ada@partner.com'],
    });
    // Exclude one occurrence so exDates (a Date[]) is exercised in the round-trip too.
    await service.excludeOccurrence(created.id, iso('2026-03-08T14:00:00Z'));

    // Fresh instance reading the same directory (simulates a restart).
    const reopened = new FileCalendarRepo(dir);
    const loaded = await reopened.getEvent(created.id);
    expect(loaded).not.toBeNull();
    expect(loaded?.summary).toBe('Roadmap review');
    expect(loaded?.description).toBe('Q2 planning');
    expect(loaded?.conferencing).toBe('https://meet.example/roadmap');
    expect(loaded?.start).toBeInstanceOf(Date);
    expect(loaded?.start.toISOString()).toBe('2026-03-01T14:00:00.000Z');
    expect(loaded?.end.toISOString()).toBe('2026-03-01T15:00:00.000Z');
    expect(loaded?.rrule).toContain('FREQ=WEEKLY');
    expect(loaded?.attendees[0]?.email).toBe('ada@partner.com');
    expect(loaded?.exDates[0]).toBeInstanceOf(Date);
    expect(loaded?.exDates[0]?.toISOString()).toBe('2026-03-08T14:00:00.000Z');
  });

  it('starts empty when the file is absent', async () => {
    const repo = new FileCalendarRepo(calTmpDir());
    expect(await repo.eventsByCalendar('cal-me')).toEqual([]);
    expect(await repo.getEvent('nope')).toBeNull();
  });
});
