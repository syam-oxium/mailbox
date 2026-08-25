import { describe, it, expect } from 'vitest';
import {
  createInboundSecurity,
  ingestRaw,
  SequentialIds,
  type DeliverableMessage,
  type QuarantinedMessage,
} from '../../src/index';

const raw = (opts: { from?: string; subject?: string; body?: string } = {}) =>
  Buffer.from(
    [
      `From: ${opts.from ?? 'sender@partner.example'}`,
      'To: me@acme.com',
      `Subject: ${opts.subject ?? 'Hello'}`,
      'Message-ID: <m1@partner.example>',
      '',
      opts.body ?? 'A normal message',
    ].join('\r\n'),
  );

function harness() {
  const { service } = createInboundSecurity();
  const delivered: DeliverableMessage[] = [];
  const forwarded: QuarantinedMessage[] = [];
  const deps = {
    inbound: service,
    ids: new SequentialIds(),
    deliver: async (m: DeliverableMessage) => {
      delivered.push(m);
    },
    forwardQuarantined: async (m: QuarantinedMessage) => {
      forwarded.push(m);
    },
  };
  return { deps, delivered, forwarded };
}

describe('smtp-ingest / quarantine forwarding (retention hand-off)', () => {
  it('forwards a quarantined message with content, recipients, and pipeline reasons', async () => {
    const { deps, delivered, forwarded } = harness();
    // DMARC fail → the auth stage quarantines.
    const result = await ingestRaw(
      {
        ...deps,
        authenticate: async () => ({ spf: 'pass', dkim: 'pass', dmarc: 'fail', arc: 'none' }),
      },
      raw({ subject: 'Wire request' }),
      { rcptTo: ['me@acme.com'] },
    );
    expect(result.disposition).toBe('quarantine');
    expect(result.delivered).toBe(false);
    expect(result.forwarded).toBe(true);
    expect(delivered).toHaveLength(0);
    expect(forwarded).toHaveLength(1);
    const held = forwarded[0]!;
    expect(held.disposition).toBe('quarantine');
    expect(held.to).toEqual(['me@acme.com']);
    expect(held.subject).toBe('Wire request');
    expect(held.body).toContain('A normal message'); // content retained, not just metadata
    expect(held.reasons.some((r) => r.includes('dmarc'))).toBe(true);
  });

  it('deliverable mail is delivered, never forwarded', async () => {
    const { deps, delivered, forwarded } = harness();
    const result = await ingestRaw(deps, raw(), { rcptTo: ['me@acme.com'] });
    expect(result.delivered).toBe(true);
    expect(result.forwarded).toBe(false);
    expect(delivered).toHaveLength(1);
    expect(forwarded).toHaveLength(0);
  });

  it('rejected mail is neither delivered nor forwarded — a reject is final', async () => {
    const delivered: DeliverableMessage[] = [];
    const forwarded: QuarantinedMessage[] = [];
    // Deterministic reject: a content-compliance rule with disposition `reject`.
    const { service } = createInboundSecurity({
      config: {
        spamThreshold: 5,
        sandboxEnabled: true,
        maliciousHashes: [],
        dangerousExtensions: [],
        dmarcAllowlist: [],
        contentRules: [{ id: 'r1', phrase: 'forbidden phrase', disposition: 'reject' }],
      },
    });
    const result = await ingestRaw(
      {
        inbound: service,
        ids: new SequentialIds(),
        deliver: async (m) => {
          delivered.push(m);
        },
        forwardQuarantined: async (m) => {
          forwarded.push(m);
        },
      },
      raw({ body: 'this contains the forbidden phrase indeed' }),
      { rcptTo: ['me@acme.com'] },
    );
    expect(result.disposition).toBe('reject');
    expect(result.delivered).toBe(false);
    expect(result.forwarded).toBe(false);
    expect(delivered).toHaveLength(0);
    expect(forwarded).toHaveLength(0);
  });

  it('without a forwardQuarantined dep, quarantine still withholds (legacy behavior)', async () => {
    const { service } = createInboundSecurity();
    const delivered: DeliverableMessage[] = [];
    const result = await ingestRaw(
      {
        inbound: service,
        ids: new SequentialIds(),
        deliver: async (m) => {
          delivered.push(m);
        },
        authenticate: async () => ({ spf: 'pass', dkim: 'pass', dmarc: 'fail', arc: 'none' }),
      },
      raw(),
      { rcptTo: ['me@acme.com'] },
    );
    expect(result.disposition).toBe('quarantine');
    expect(result.forwarded).toBe(false);
    expect(delivered).toHaveLength(0);
  });
});
