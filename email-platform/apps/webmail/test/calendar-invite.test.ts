import { describe, it, expect } from 'vitest';
import type { AttachmentBlobStore, AttachmentMeta } from '@email-platform/mailbox';
import {
  buildInviteVM,
  isCalendarInvite,
  invitesForAttachments,
  overlayStoredResponse,
} from '@app/lib/calendar-invite';

const INVITE = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'METHOD:REQUEST',
  'BEGIN:VEVENT',
  'UID:puw-abft-xob@google.com',
  'SUMMARY:JaisPro & Oxium',
  'DTSTART:20260704T053000Z',
  'DTEND:20260704T060000Z',
  'LOCATION:https://meet.google.com/puw-abft-xob',
  'DESCRIPTION:Quarterly sync. Join with Google Meet.',
  'ORGANIZER;CN="Aryan Kumar":mailto:aryan@jaispro.com',
  'ATTENDEE;CN="Aryan Kumar";PARTSTAT=ACCEPTED:mailto:aryan@jaispro.com',
  'ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:syamraju@oxiumai.com',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('isCalendarInvite', () => {
  it('matches by content type and by .ics filename', () => {
    expect(isCalendarInvite('text/calendar; method=REQUEST', 'invite.ics')).toBe(true);
    expect(isCalendarInvite('application/octet-stream', 'meeting.ICS')).toBe(true);
    expect(isCalendarInvite('application/pdf', 'spec.pdf')).toBe(false);
    expect(isCalendarInvite('image/png', 'photo.png')).toBe(false);
  });
});

describe('buildInviteVM', () => {
  it('extracts the event, guests, meeting link and the viewer’s own status', () => {
    const before = new Date('2026-07-01T00:00:00Z');
    const vm = buildInviteVM(INVITE, 'att_1', 'syamraju@oxiumai.com', before);
    expect(vm).not.toBeNull();
    expect(vm!.title).toBe('JaisPro & Oxium');
    expect(vm!.method).toBe('REQUEST');
    expect(vm!.meetingLink).toBe('https://meet.google.com/puw-abft-xob');
    expect(vm!.organizer).toEqual({ email: 'aryan@jaispro.com', name: 'Aryan Kumar' });
    expect(vm!.guests).toHaveLength(2);
    const you = vm!.guests.find((g) => g.isYou);
    expect(you?.email).toBe('syamraju@oxiumai.com');
    expect(vm!.yourResponse).toBe('NEEDS-ACTION');
    expect(vm!.guests.find((g) => g.isOrganizer)?.email).toBe('aryan@jaispro.com');
    expect(vm!.expired).toBe(false);
  });

  it('marks the invite expired once the end instant has passed', () => {
    const after = new Date('2026-07-05T00:00:00Z');
    const vm = buildInviteVM(INVITE, 'att_1', 'syamraju@oxiumai.com', after);
    expect(vm!.expired).toBe(true);
  });

  it('returns null for content that is not a valid VEVENT', () => {
    expect(buildInviteVM('not an ics file', 'att_1', 'me@acme.com', new Date())).toBeNull();
  });
});

describe('invitesForAttachments', () => {
  const enc = new TextEncoder();
  const blobs: AttachmentBlobStore = {
    get: async (id) =>
      id === 'blob-ics'
        ? {
            bytes: enc.encode(INVITE),
            contentType: 'text/calendar',
            filename: 'invite.ics',
            size: 1,
          }
        : null,
    put: async () => ({ id: 'x', size: 0, sha256: '' }),
    delete: async () => {},
  };
  const meta = (over: Partial<AttachmentMeta>): AttachmentMeta => ({
    id: 'att',
    blobId: 'blob',
    filename: 'f',
    contentType: 'application/octet-stream',
    size: 1,
    inline: false,
    sha256: 's',
    ...over,
  });

  it('builds one card per calendar attachment and ignores the rest', async () => {
    const out = await invitesForAttachments(
      blobs,
      [
        meta({
          id: 'att_1',
          blobId: 'blob-ics',
          filename: 'invite.ics',
          contentType: 'text/calendar',
        }),
        meta({
          id: 'att_2',
          blobId: 'blob-pdf',
          filename: 'spec.pdf',
          contentType: 'application/pdf',
        }),
      ],
      'syamraju@oxiumai.com',
      new Date('2026-07-01T00:00:00Z'),
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.attachmentId).toBe('att_1');
    expect(out[0]?.title).toBe('JaisPro & Oxium');
  });

  it('returns nothing when there are no attachments', async () => {
    expect(await invitesForAttachments(blobs, undefined, 'me@acme.com', new Date())).toEqual([]);
  });

  it('dedupes the same invitation attached twice (text/calendar part + application/ics file)', async () => {
    // Google attaches the SAME event twice; without UID dedup the reader sees two identical cards.
    const out = await invitesForAttachments(
      blobs,
      [
        meta({ id: 'att_1', blobId: 'blob-ics', filename: '', contentType: 'text/calendar' }),
        meta({
          id: 'att_2',
          blobId: 'blob-ics',
          filename: 'invite.ics',
          contentType: 'application/ics',
        }),
      ],
      'syamraju@oxiumai.com',
      new Date('2026-07-01T00:00:00Z'),
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.attachmentId).toBe('att_1'); // first parse of the UID wins
  });

  it('overlays the stored RSVP so a saved Yes does not render as Awaiting', async () => {
    const out = await invitesForAttachments(
      blobs,
      [
        meta({
          id: 'att_1',
          blobId: 'blob-ics',
          filename: 'invite.ics',
          contentType: 'text/calendar',
        }),
      ],
      'syamraju@oxiumai.com',
      new Date('2026-07-01T00:00:00Z'),
      // The stored calendar event carries the viewer's saved response (differently cased email).
      async (uid) =>
        uid === 'puw-abft-xob@google.com'
          ? { attendees: [{ email: 'SyamRaju@OxiumAI.com', partstat: 'ACCEPTED' }] }
          : undefined,
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.yourResponse).toBe('ACCEPTED');
    expect(out[0]?.guests.find((g) => g.isYou)?.partstat).toBe('ACCEPTED');
    // Other guests' badges are untouched.
    expect(out[0]?.guests.find((g) => g.isOrganizer)?.partstat).toBe('ACCEPTED');
  });
});

describe('overlayStoredResponse', () => {
  const vm = buildInviteVM(INVITE, 'att_1', 'syamraju@oxiumai.com', new Date('2026-07-01'))!;

  it('returns the VM unchanged when there is no stored event or no stored answer', () => {
    expect(overlayStoredResponse(vm, undefined, 'syamraju@oxiumai.com')).toBe(vm);
    expect(
      overlayStoredResponse(
        vm,
        { attendees: [{ email: 'syamraju@oxiumai.com', partstat: 'NEEDS-ACTION' }] },
        'syamraju@oxiumai.com',
      ),
    ).toBe(vm);
    expect(
      overlayStoredResponse(
        vm,
        { attendees: [{ email: 'someone-else@x.com', partstat: 'ACCEPTED' }] },
        'syamraju@oxiumai.com',
      ),
    ).toBe(vm);
  });

  it('applies the stored partstat to yourResponse and the You guest row (immutably)', () => {
    const next = overlayStoredResponse(
      vm,
      { attendees: [{ email: 'syamraju@oxiumai.com', partstat: 'TENTATIVE' }] },
      'syamraju@oxiumai.com',
    );
    expect(next).not.toBe(vm);
    expect(next.yourResponse).toBe('TENTATIVE');
    expect(next.guests.find((g) => g.isYou)?.partstat).toBe('TENTATIVE');
    expect(vm.yourResponse).toBe('NEEDS-ACTION'); // input untouched
  });
});
