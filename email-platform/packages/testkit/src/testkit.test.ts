import { describe, it, expect } from 'vitest';
import { FakeClock } from './clock';
import { FakeEventBus } from './event-bus';

describe('testkit/clock', () => {
  it('advances deterministically', () => {
    const c = new FakeClock(new Date('2026-01-01T00:00:00Z'));
    c.advance(1000);
    expect(c.now().toISOString()).toBe('2026-01-01T00:00:01.000Z');
  });
});

describe('testkit/event-bus', () => {
  it('delivers events to subscribers and dedupes by idempotency key', async () => {
    const bus = new FakeEventBus();
    const seen: string[] = [];
    bus.subscribe('mail.message.filed', (p) => {
      seen.push((p as { messageId: string }).messageId);
    });
    const payload = { messageId: 'm1', mailboxId: 'mb1', folder: 'INBOX' };
    await bus.publish('mail.message.filed', payload, 'k1');
    await bus.publish('mail.message.filed', payload, 'k1'); // duplicate, should be dropped
    expect(seen).toEqual(['m1']);
    expect(bus.published).toHaveLength(1);
  });

  it('rejects payloads that violate the contract', async () => {
    const bus = new FakeEventBus();
    await expect(bus.publish('mail.message.filed', { bogus: true }, 'k2')).rejects.toThrow();
  });
});
