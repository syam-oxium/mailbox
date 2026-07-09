import { describe, it, expect } from 'vitest';
import { parseICalendar } from '@email-platform/calendar';
import { buildEventIcs, parseGuests } from '@app/lib/chat-event-ics';

const ORG = 'me@acme.com';
const BASE = {
  title: 'Team sync',
  startIso: '2026-07-10T09:00:00.000Z',
  endIso: '2026-07-10T09:30:00.000Z',
};

describe('buildEventIcs', () => {
  it('builds a parseable iCalendar REQUEST that round-trips the core fields', () => {
    const r = buildEventIcs(BASE, ORG, 'Demo User', 'evt-1@chat.local');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.filename).toBe('Team-sync.ics');

    const { event, method } = parseICalendar(r.ics);
    expect(method).toBe('REQUEST');
    expect(event.uid).toBe('evt-1@chat.local');
    expect(event.summary).toBe('Team sync');
    // formatICalDate emits UTC at second precision, so a zero-ms instant round-trips exactly.
    expect(event.start.toISOString()).toBe(BASE.startIso);
    expect(event.end.toISOString()).toBe(BASE.endIso);
    expect(event.organizer).toBe(ORG);
    // The organizer is always emitted as an ACCEPTED attendee so the card has at least one guest row.
    expect(event.attendees?.some((a) => a.email === ORG && a.partstat === 'ACCEPTED')).toBe(true);
  });

  it('serializes optional location, notes and guests (organizer de-duplicated)', () => {
    const r = buildEventIcs(
      {
        ...BASE,
        location: 'https://meet.example.com/x',
        notes: 'Bring updates',
        guests: `a@x.com, b@y.com, ${ORG}`,
      },
      ORG,
      'Demo User',
      'evt-2@chat.local',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const { event } = parseICalendar(r.ics);
    expect(event.location).toBe('https://meet.example.com/x');
    expect(event.description).toBe('Bring updates');
    const emails = event.attendees?.map((a) => a.email) ?? [];
    expect(emails).toEqual(expect.arrayContaining(['a@x.com', 'b@y.com', ORG]));
    // The organizer appears exactly once even though it was also typed into the guests field.
    expect(emails.filter((e) => e === ORG)).toHaveLength(1);
  });

  it('rejects an end before the start (without a valid result)', () => {
    const r = buildEventIcs(
      { ...BASE, endIso: '2026-07-10T08:00:00.000Z' },
      ORG,
      undefined,
      'evt-3@chat.local',
    );
    expect(r).toEqual({ ok: false, message: expect.stringContaining('before it starts') });
  });

  it('rejects an empty / whitespace-only title', () => {
    const r = buildEventIcs({ ...BASE, title: '   ' }, ORG, undefined, 'evt-4@chat.local');
    expect(r.ok).toBe(false);
  });

  it('rejects an unsafe location link scheme', () => {
    const r = buildEventIcs(
      { ...BASE, location: 'javascript:alert(1)' },
      ORG,
      undefined,
      'evt-5@chat.local',
    );
    expect(r).toEqual({ ok: false, message: expect.stringContaining('not allowed') });
  });

  it('rejects an unparseable start/end', () => {
    const r = buildEventIcs(
      { ...BASE, startIso: 'not-a-date' },
      ORG,
      undefined,
      'evt-6@chat.local',
    );
    expect(r.ok).toBe(false);
  });
});

describe('parseGuests', () => {
  it('splits on commas / semicolons / whitespace, trims, de-dupes and drops non-emails', () => {
    expect(parseGuests('a@x.com, b@y.com;a@x.com  c@z.com notanemail')).toEqual([
      'a@x.com',
      'b@y.com',
      'c@z.com',
    ]);
  });

  it('returns [] for empty / undefined input', () => {
    expect(parseGuests(undefined)).toEqual([]);
    expect(parseGuests('   ')).toEqual([]);
  });
});
