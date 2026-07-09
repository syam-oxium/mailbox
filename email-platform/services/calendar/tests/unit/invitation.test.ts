import { describe, it, expect } from 'vitest';
import { createCalendar, parseICalendar } from '../../src/index';

/**
 * Inbound iMIP invitation handling (SYS-CAL-002): the extended VEVENT parser (TZID / all-day /
 * DESCRIPTION / CN) and the respond-to-invitation upsert that records an RSVP and emails the
 * organizer a REPLY.
 */

// A Google-Calendar-style REQUEST: zoned DTSTART (no trailing Z), quoted CN, a DESCRIPTION, and two
// attendees. 11:00 in Asia/Kolkata (UTC+5:30) is 05:30Z.
const GOOGLE_INVITE = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'METHOD:REQUEST',
  'BEGIN:VEVENT',
  'UID:puw-abft-xob@google.com',
  'SUMMARY:JaisPro & Oxium',
  'DTSTART;TZID=Asia/Kolkata:20260704T110000',
  'DTEND;TZID=Asia/Kolkata:20260704T113000',
  'LOCATION:https://meet.google.com/puw-abft-xob',
  'DESCRIPTION:Join with Google Meet',
  'ORGANIZER;CN="Aryan Kumar":mailto:aryan@jaispro.com',
  'ATTENDEE;CN="Aryan Kumar";PARTSTAT=ACCEPTED:mailto:aryan@jaispro.com',
  'ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:syamraju@oxiumai.com',
  'SEQUENCE:0',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('parseICalendar (extended)', () => {
  it('resolves a zoned DTSTART to the correct absolute instant', () => {
    const { event, method } = parseICalendar(GOOGLE_INVITE);
    expect(method).toBe('REQUEST');
    expect(event.start.toISOString()).toBe('2026-07-04T05:30:00.000Z'); // 11:00 IST
    expect(event.end.toISOString()).toBe('2026-07-04T06:00:00.000Z');
    expect(event.allDay).toBeUndefined();
  });

  it('captures description, organizer CN, and attendee CN + partstat', () => {
    const { event } = parseICalendar(GOOGLE_INVITE);
    expect(event.description).toBe('Join with Google Meet');
    expect(event.organizer).toBe('aryan@jaispro.com');
    expect(event.organizerName).toBe('Aryan Kumar');
    expect(event.attendees).toEqual([
      { email: 'aryan@jaispro.com', partstat: 'ACCEPTED', cn: 'Aryan Kumar' },
      { email: 'syamraju@oxiumai.com', partstat: 'NEEDS-ACTION' },
    ]);
  });

  it('flags a VALUE=DATE DTSTART as an all-day event', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:allday@x',
      'SUMMARY:Team offsite',
      'DTSTART;VALUE=DATE:20260706',
      'DTEND;VALUE=DATE:20260708',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const { event } = parseICalendar(ics);
    expect(event.allDay).toBe(true);
    expect(event.start.toISOString()).toBe('2026-07-06T00:00:00.000Z');
  });
});

describe('CalendarService.respondToInvitation (SYS-CAL-002)', () => {
  it('imports the invite, records the RSVP, and emails the organizer a REPLY', async () => {
    const { service, repo, imip } = createCalendar();
    const responder = 'syamraju@oxiumai.com';

    const event = await service.respondToInvitation(
      'cal:syamraju@oxiumai.com',
      responder,
      GOOGLE_INVITE,
      'ACCEPTED',
    );

    // The responder's partstat is recorded on the stored event.
    expect(event.attendees.find((a) => a.email === responder)?.partstat).toBe('ACCEPTED');
    const stored = await repo.eventsByCalendar('cal:syamraju@oxiumai.com');
    expect(stored).toHaveLength(1);

    // A REPLY was emailed to the organizer.
    expect(imip.messages).toHaveLength(1);
    expect(imip.messages[0]?.to).toEqual(['aryan@jaispro.com']);
    expect(imip.messages[0]?.method).toBe('REPLY');
  });

  it('matches the responder to their attendee row case-insensitively (no duplicate row)', async () => {
    const { service } = createCalendar();
    // The ICS lists syamraju@oxiumai.com; the session actor is differently cased. An exact-match would
    // append a second attendee row and leave the real one stuck at NEEDS-ACTION.
    const event = await service.respondToInvitation(
      'cal:syamraju@oxiumai.com',
      'SyamRaju@OxiumAI.com',
      GOOGLE_INVITE,
      'ACCEPTED',
    );
    expect(event.attendees).toHaveLength(2);
    expect(event.attendees.find((a) => a.email === 'syamraju@oxiumai.com')?.partstat).toBe(
      'ACCEPTED',
    );
  });

  it('findByUid returns the stored event for a UID (and undefined otherwise)', async () => {
    const { service } = createCalendar();
    const cal = 'cal:syamraju@oxiumai.com';
    expect(await service.findByUid(cal, 'puw-abft-xob@google.com')).toBeUndefined();
    await service.respondToInvitation(cal, 'syamraju@oxiumai.com', GOOGLE_INVITE, 'ACCEPTED');
    const found = await service.findByUid(cal, 'puw-abft-xob@google.com');
    expect(found?.summary).toBe('JaisPro & Oxium');
    expect(found?.attendees.find((a) => a.email === 'syamraju@oxiumai.com')?.partstat).toBe(
      'ACCEPTED',
    );
    expect(await service.findByUid(cal, 'other-uid@x')).toBeUndefined();
  });

  it('dedupes by UID and updates the partstat on a second response (no duplicate event)', async () => {
    const { service, repo } = createCalendar();
    const cal = 'cal:syamraju@oxiumai.com';
    await service.respondToInvitation(cal, 'syamraju@oxiumai.com', GOOGLE_INVITE, 'ACCEPTED');
    const after = await service.respondToInvitation(
      cal,
      'syamraju@oxiumai.com',
      GOOGLE_INVITE,
      'DECLINED',
    );
    expect(await repo.eventsByCalendar(cal)).toHaveLength(1);
    expect(after.attendees.find((a) => a.email === 'syamraju@oxiumai.com')?.partstat).toBe(
      'DECLINED',
    );
  });
});
