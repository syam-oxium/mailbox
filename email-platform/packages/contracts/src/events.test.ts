import { describe, it, expect } from 'vitest';
import { InboundMessageReceivedSchema, EventSchemas } from './events';

describe('contracts/events', () => {
  it('validates a well-formed InboundMessageReceived payload', () => {
    const parsed = InboundMessageReceivedSchema.safeParse({
      messageId: 'm1',
      mailFrom: 'a@acme.com',
      rcptTo: ['b@corp.com'],
      rawSize: 1024,
      receivedAt: new Date().toISOString(),
      authVerdict: { spf: 'pass', dkim: 'pass', dmarc: 'pass', aligned: true },
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects an inbound message with no recipients', () => {
    const parsed = InboundMessageReceivedSchema.safeParse({
      messageId: 'm1',
      mailFrom: 'a@acme.com',
      rcptTo: [],
      rawSize: 0,
      receivedAt: new Date().toISOString(),
      authVerdict: { spf: 'none', dkim: 'none', dmarc: 'none', aligned: false },
    });
    expect(parsed.success).toBe(false);
  });

  it('exposes a schema for every registered event type', () => {
    expect(Object.keys(EventSchemas)).toContain('mail.inbound.received');
    expect(Object.keys(EventSchemas)).toContain('smb.collision.detected');
  });
});
