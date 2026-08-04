import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCalendar, FileCalendarRepo, RandomIds } from '../../src/index';

let dirs: string[] = [];
let seq = 0;
function tmp(): string {
  seq += 1;
  const d = join(tmpdir(), `ep-cal-ids-${process.pid}-${seq}`);
  dirs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dirs) await fs.rm(d, { recursive: true, force: true });
  dirs = [];
});

const input = (summary: string) => ({
  calendarId: 'cal:me@acme.com',
  organizer: 'me@acme.com',
  summary,
  start: new Date('2026-03-01T14:00:00Z'),
  end: new Date('2026-03-01T15:00:00Z'),
});

/**
 * Regression guard for the durable-repo id rule (same class of bug as the mailbox/chat/work
 * collisions): SequentialIds restarts its counter at 1 on process restart, so over a persisted
 * FileCalendarRepo a new event mints an id that collides with — and silently overwrites — an
 * existing event. Durable compositions must pair FileCalendarRepo with RandomIds.
 */
describe('calendar / durable ids (restart collision)', () => {
  it('demonstrates the hazard: default SequentialIds collides across a restart', async () => {
    const dir = tmp();
    const first = createCalendar({ repo: new FileCalendarRepo(dir) });
    const a = await first.service.createEvent(input('Kickoff'));

    // Simulate a redeploy: fresh service (fresh SequentialIds counter), same durable directory.
    const second = createCalendar({ repo: new FileCalendarRepo(dir) });
    const b = await second.service.createEvent(input('Retro'));

    expect(b.id).toBe(a.id); // the collision — 'Retro' overwrote 'Kickoff'
    const events = await new FileCalendarRepo(dir).eventsByCalendar('cal:me@acme.com');
    expect(events).toHaveLength(1);
  });

  it('RandomIds keeps both events across a restart', async () => {
    const dir = tmp();
    const first = createCalendar({ repo: new FileCalendarRepo(dir), ids: new RandomIds() });
    const a = await first.service.createEvent(input('Kickoff'));

    const second = createCalendar({ repo: new FileCalendarRepo(dir), ids: new RandomIds() });
    const b = await second.service.createEvent(input('Retro'));

    expect(b.id).not.toBe(a.id);
    const events = await new FileCalendarRepo(dir).eventsByCalendar('cal:me@acme.com');
    expect(events).toHaveLength(2);
  });
});
