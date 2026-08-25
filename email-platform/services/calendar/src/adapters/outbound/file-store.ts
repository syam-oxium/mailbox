import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type {
  CalendarEvent,
  EventAttendee,
  Resource,
  ResourceBooking,
  Reminder,
} from '../../domain/event';
import type { CalendarGrant } from '../../domain/access';
import type { CalendarRepo } from '../../ports/outbound/ports';

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate when the file's mtime changes, so a
 * SEPARATE process that only reads sees writes made by another process without a restart. Single
 * writer per file is assumed. Mirrors identity-directory's / tasks' JsonKeyedStore, adding
 * (de)serialize hooks so Date fields survive a JSON round-trip.
 */
class JsonKeyedStore<T> {
  private cache: Map<string, T> | null = null;
  private mtimeMs = -1;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly keyOf: (item: T) => string,
    private readonly toJson: (item: T) => unknown,
    private readonly fromJson: (raw: unknown) => T,
  ) {}

  private async load(): Promise<Map<string, T>> {
    let stat: Awaited<ReturnType<typeof fs.stat>>;
    try {
      stat = await fs.stat(this.filePath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        // The file genuinely does not exist yet (fresh install) — an empty store is correct.
        this.cache = this.cache ?? new Map();
        return this.cache;
      }
      // Any OTHER stat failure (EACCES, EIO, …) must NOT be treated as "empty store" — fail loud.
      throw err;
    }
    if (this.cache && stat.mtimeMs === this.mtimeMs) return this.cache;
    // Reads below (EACCES) or a corrupt/partial file (SyntaxError) also propagate for the same reason.
    const raw = await fs.readFile(this.filePath, 'utf8');
    const list: unknown = JSON.parse(raw);
    const map = new Map<string, T>();
    if (Array.isArray(list)) {
      for (const it of list) {
        const item = this.fromJson(it);
        map.set(this.keyOf(item), item);
      }
    }
    this.cache = map;
    this.mtimeMs = stat.mtimeMs;
    return this.cache;
  }

  private persist(map: Map<string, T>): Promise<void> {
    const write = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      const payload = [...map.values()].map((it) => this.toJson(it));
      await fs.writeFile(tmp, JSON.stringify(payload, null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
      this.mtimeMs = (await fs.stat(this.filePath)).mtimeMs;
    });
    // Keep the chain SETTLED-OK. `.then` on a REJECTED promise skips its callback entirely, so a
    // single failed write (a full disk, a transient EACCES) would turn every subsequent write on
    // this instance into a silent no-op for the rest of the process's lifetime — the user keeps
    // working and nothing is ever persisted again. Swallowing the rejection HERE only affects
    // sequencing; the caller still receives the real failure through `write`.
    this.writeChain = write.then(
      () => undefined,
      () => undefined,
    );
    return write;
  }

  async put(item: T): Promise<void> {
    const map = await this.load();
    map.set(this.keyOf(item), item);
    await this.persist(map);
  }
  async byKey(key: string): Promise<T | null> {
    return (await this.load()).get(key) ?? null;
  }
  async values(): Promise<T[]> {
    return [...(await this.load()).values()];
  }
  async remove(key: string): Promise<void> {
    const map = await this.load();
    if (map.delete(key)) await this.persist(map);
  }
}

/** On-disk shape of a CalendarEvent: Date fields become ISO strings. */
interface StoredEvent {
  id: string;
  uid: string;
  calendarId: string;
  organizer: string;
  summary: string;
  location?: string;
  description?: string;
  allDay?: boolean;
  conferencing?: string;
  start: string;
  end: string;
  rrule?: string;
  exDates: string[];
  attendees: EventAttendee[];
  resourceId?: string;
  reminderMinutes: number[];
  sequence: number;
}

function eventToJson(event: CalendarEvent): StoredEvent {
  return {
    id: event.id,
    uid: event.uid,
    calendarId: event.calendarId,
    organizer: event.organizer,
    summary: event.summary,
    location: event.location,
    description: event.description,
    allDay: event.allDay,
    conferencing: event.conferencing,
    start: event.start.toISOString(),
    end: event.end.toISOString(),
    rrule: event.rrule,
    exDates: event.exDates.map((d) => d.toISOString()),
    attendees: event.attendees,
    resourceId: event.resourceId,
    reminderMinutes: event.reminderMinutes,
    sequence: event.sequence,
  };
}

function eventFromJson(raw: unknown): CalendarEvent {
  const s = raw as StoredEvent;
  return {
    id: s.id,
    uid: s.uid,
    calendarId: s.calendarId,
    organizer: s.organizer,
    summary: s.summary,
    location: s.location,
    description: s.description,
    allDay: s.allDay,
    conferencing: s.conferencing,
    start: new Date(s.start),
    end: new Date(s.end),
    rrule: s.rrule,
    exDates: (s.exDates ?? []).map((iso) => new Date(iso)),
    attendees: s.attendees ?? [],
    resourceId: s.resourceId,
    reminderMinutes: s.reminderMinutes ?? [],
    sequence: s.sequence ?? 0,
  };
}

/**
 * Durable CalendarRepo. Events are persisted to one JSON file per store dir
 * (<dir>/calendar-events.json), keyed by event id, with Date fields serialized to ISO on write and
 * revived to Date on read — so a recurring event's start/end/exDates survive a restart intact.
 *
 * Resources, bookings, grants and reminders are transient scheduling state (SYS-CAL-005/007) that
 * the platform re-registers at boot; they are held in memory here, matching InMemoryCalendarRepo's
 * behaviour for those ports while making the event record itself durable.
 */
export class FileCalendarRepo implements CalendarRepo {
  private readonly events: JsonKeyedStore<CalendarEvent>;
  private resources = new Map<string, Resource>();
  private bookings: ResourceBooking[] = [];
  private grantsByCal = new Map<string, CalendarGrant[]>();
  private reminders: Reminder[] = [];

  constructor(dir: string) {
    this.events = new JsonKeyedStore(
      join(dir, 'calendar-events.json'),
      (e) => e.id,
      eventToJson,
      eventFromJson,
    );
  }

  putEvent(event: CalendarEvent): Promise<void> {
    return this.events.put(event);
  }
  getEvent(id: string): Promise<CalendarEvent | null> {
    return this.events.byKey(id);
  }
  removeEvent(id: string): Promise<void> {
    return this.events.remove(id);
  }
  async eventsByCalendar(calendarId: string): Promise<CalendarEvent[]> {
    return (await this.events.values()).filter((e) => e.calendarId === calendarId);
  }
  async eventsByAttendee(email: string): Promise<CalendarEvent[]> {
    return (await this.events.values()).filter(
      (e) => e.organizer === email || e.attendees.some((a) => a.email === email),
    );
  }

  async putResource(resource: Resource): Promise<void> {
    this.resources.set(resource.id, resource);
  }
  async getResource(id: string): Promise<Resource | null> {
    return this.resources.get(id) ?? null;
  }
  async bookingsForResource(resourceId: string): Promise<ResourceBooking[]> {
    return this.bookings.filter((b) => b.resourceId === resourceId);
  }
  async putBooking(booking: ResourceBooking): Promise<void> {
    this.bookings.push(booking);
  }
  async removeBookingsForEvent(eventId: string): Promise<void> {
    this.bookings = this.bookings.filter((b) => b.eventId !== eventId);
  }

  async setGrant(calendarId: string, grant: CalendarGrant): Promise<void> {
    const list = this.grantsByCal.get(calendarId) ?? [];
    const filtered = list.filter((g) => g.userId !== grant.userId);
    filtered.push(grant);
    this.grantsByCal.set(calendarId, filtered);
  }
  async grants(calendarId: string): Promise<CalendarGrant[]> {
    return this.grantsByCal.get(calendarId) ?? [];
  }

  async putReminder(reminder: Reminder): Promise<void> {
    this.reminders.push(reminder);
  }
  async dueReminders(now: Date): Promise<Reminder[]> {
    return this.reminders.filter((r) => !r.fired && r.fireAt.getTime() <= now.getTime());
  }
  async markReminderFired(eventId: string, fireAt: Date): Promise<void> {
    for (const r of this.reminders) {
      if (r.eventId === eventId && r.fireAt.getTime() === fireAt.getTime()) r.fired = true;
    }
  }
}
