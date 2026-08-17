import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeClock } from '@email-platform/testkit';
import { createInboundSecurity, FileInboundStore, RandomIds } from '../../src/index';

let dirs: string[] = [];
let seq = 0;
function tmp(): string {
  seq += 1;
  const d = join(tmpdir(), `ep-quarantine-${process.pid}-${seq}`);
  dirs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dirs) await fs.rm(d, { recursive: true, force: true });
  dirs = [];
});

const clockAt = (iso: string) => new FakeClock(new Date(iso));

describe('inbound-security / recordQuarantine (externally-decided quarantine)', () => {
  it('records a pending entry with envelope metadata and a content reference', async () => {
    const { service } = createInboundSecurity({ clock: clockAt('2026-08-01T00:00:00Z') });
    const entry = await service.recordQuarantine({
      messageId: 'abc@mx',
      reason: 'auth:dmarc-fail',
      from: 'spoof@bank.example',
      to: ['me@acme.com'],
      subject: 'Urgent wire',
      contentRef: 'att_retained123',
    });
    expect(entry.state).toBe('pending_review');
    expect(entry.from).toBe('spoof@bank.example');
    expect(entry.to).toEqual(['me@acme.com']);
    expect(entry.contentRef).toBe('att_retained123');
    const listed = await service.listQuarantine();
    expect(listed).toHaveLength(1);
  });

  it('rejects blank messageId or reason', async () => {
    const { service } = createInboundSecurity();
    await expect(service.recordQuarantine({ messageId: ' ', reason: 'x' })).rejects.toThrow();
    await expect(service.recordQuarantine({ messageId: 'm', reason: '  ' })).rejects.toThrow();
  });
});

describe('inbound-security / purgeExpiredQuarantine (retention window)', () => {
  it('drops entries older than the window and returns them for blob cleanup', async () => {
    const clock = clockAt('2026-08-01T00:00:00Z');
    const { service } = createInboundSecurity({ clock });
    const old = await service.recordQuarantine({
      messageId: 'old@mx',
      reason: 'r',
      contentRef: 'att_old',
    });
    clock.advance(31 * 24 * 60 * 60 * 1000); // 31 days
    const fresh = await service.recordQuarantine({ messageId: 'new@mx', reason: 'r' });

    const purged = await service.purgeExpiredQuarantine(30);
    expect(purged.map((e) => e.id)).toEqual([old.id]);
    expect(purged[0]?.contentRef).toBe('att_old');
    const remaining = await service.listQuarantine();
    expect(remaining.map((e) => e.id)).toEqual([fresh.id]);
  });

  it('rejects a non-positive window', async () => {
    const { service } = createInboundSecurity();
    await expect(service.purgeExpiredQuarantine(0)).rejects.toThrow();
  });
});

describe('inbound-security / FileInboundStore (durable quarantine)', () => {
  it('round-trips entries with Date fields across instances (restart survival)', async () => {
    const dir = tmp();
    const first = createInboundSecurity({
      store: new FileInboundStore(dir),
      ids: new RandomIds(),
      clock: clockAt('2026-08-01T12:00:00Z'),
    });
    const entry = await first.service.recordQuarantine({
      messageId: 'm1@mx',
      reason: 'auth:dmarc-fail',
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Held',
      contentRef: 'att_c1',
    });

    // Fresh instance over the same directory — a process restart.
    const second = createInboundSecurity({
      store: new FileInboundStore(dir),
      ids: new RandomIds(),
    });
    const loaded = await second.service.listQuarantine();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.id).toBe(entry.id);
    expect(loaded[0]?.quarantinedAt).toBeInstanceOf(Date);
    expect(loaded[0]?.quarantinedAt.toISOString()).toBe('2026-08-01T12:00:00.000Z');
    expect(loaded[0]?.contentRef).toBe('att_c1');
  });

  it('cross-process visibility: a second store instance sees the first writer via mtime reload', async () => {
    const dir = tmp();
    const writer = new FileInboundStore(dir);
    const reader = new FileInboundStore(dir);
    expect(await reader.listQuarantine()).toHaveLength(0);
    await writer.putQuarantine({
      id: 'q-1',
      messageId: 'm@mx',
      reason: 'r',
      state: 'pending_review',
      quarantinedAt: new Date('2026-08-01T00:00:00Z'),
    });
    expect((await reader.listQuarantine()).map((e) => e.id)).toEqual(['q-1']);
  });

  it('removeQuarantine deletes durably; a corrupt file THROWS instead of reading empty', async () => {
    const dir = tmp();
    const store = new FileInboundStore(dir);
    await store.putQuarantine({
      id: 'q-1',
      messageId: 'm@mx',
      reason: 'r',
      state: 'pending_review',
      quarantinedAt: new Date(),
    });
    await store.removeQuarantine('q-1');
    expect(await new FileInboundStore(dir).listQuarantine()).toHaveLength(0);

    await fs.writeFile(join(dir, 'quarantine.json'), '{ not json', 'utf8');
    await expect(new FileInboundStore(dir).listQuarantine()).rejects.toThrow();
  });
});
