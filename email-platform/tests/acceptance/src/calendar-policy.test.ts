import { describe, it, expect } from 'vitest';
import { createCalendar } from '@email-platform/calendar';

/** SYS-CAL-009 — calendar features are admin-configurable / policy-gated (resources, sharing). */
describe('Calendar policy gating (SYS-CAL-009)', () => {
  const window = {
    start: new Date('2026-04-01T09:00:00Z'),
    end: new Date('2026-04-01T10:00:00Z'),
  };

  it('books a resource when resource booking is allowed', async () => {
    const { service } = createCalendar({
      policy: { externalSharingAllowed: true, resourceBookingAllowed: true },
    });
    await service.registerResource({ id: 'room-1', name: 'Boardroom', capacity: 10 });
    const event = await service.createEvent({
      calendarId: 'cal-1',
      organizer: 'ada@acme.example',
      summary: 'Planning',
      start: window.start,
      end: window.end,
      resourceId: 'room-1',
    });
    expect(event.resourceId).toBe('room-1');
  });

  it('refuses resource booking when disabled by policy', async () => {
    const { service } = createCalendar({
      policy: { externalSharingAllowed: true, resourceBookingAllowed: false },
    });
    await service.registerResource({ id: 'room-1', name: 'Boardroom', capacity: 10 });
    await expect(
      service.createEvent({
        calendarId: 'cal-1',
        organizer: 'ada@acme.example',
        summary: 'Planning',
        start: window.start,
        end: window.end,
        resourceId: 'room-1',
      }),
    ).rejects.toThrow(/policy/i);
  });

  it('prevents double-booking a resource (SYS-CAL-005)', async () => {
    const { service } = createCalendar({
      policy: { externalSharingAllowed: true, resourceBookingAllowed: true },
    });
    await service.registerResource({ id: 'room-1', name: 'Boardroom', capacity: 10 });
    await service.createEvent({
      calendarId: 'cal-1',
      organizer: 'ada@acme.example',
      summary: 'First',
      start: window.start,
      end: window.end,
      resourceId: 'room-1',
    });
    await expect(
      service.createEvent({
        calendarId: 'cal-1',
        organizer: 'bob@acme.example',
        summary: 'Clash',
        start: new Date('2026-04-01T09:30:00Z'),
        end: new Date('2026-04-01T10:30:00Z'),
        resourceId: 'room-1',
      }),
    ).rejects.toThrow(/booked/i);
  });
});
