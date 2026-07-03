import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import { createMta } from '../../src/index';
import { LoopbackTransport, SequentialIds } from '../../src/adapters/outbound/in-memory';
import { MAX_ATTEMPTS } from '../../src/domain/retry';

const headers = { From: 'alice@acme.com', To: 'bob@beta.com', Subject: 'Hi' };

describe('mta / queue + DKIM + delivery (SYS-MTA-001/002)', () => {
  it('signs and delivers via the loopback transport', async () => {
    const transport = new LoopbackTransport(() => 'delivered');
    const mta = createMta({ clock: new FakeClock(), ids: new SequentialIds(), transport });

    const msg = await mta.enqueue({
      from: 'alice@acme.com',
      to: ['bob@beta.com'],
      headers,
      body: 'hello',
    });
    expect(msg.dkimSignature).toMatch(/^v=1; a=rsa-sha256/);

    const reports = await mta.processDue();
    expect(reports).toEqual([
      expect.objectContaining({ recipient: 'bob@beta.com', outcome: 'delivered' }),
    ]);
    expect(transport.delivered[0]?.dkimSignature).toBe(msg.dkimSignature);
  });

  it('rejects an invalid sender address', async () => {
    const mta = createMta();
    await expect(
      mta.enqueue({ from: 'not-an-email', to: ['bob@beta.com'], headers, body: 'x' }),
    ).rejects.toBeTruthy();
  });
});

describe('mta / retry + DSN (SYS-MTA-003/004)', () => {
  it('defers with backoff then bounces and emits a DSN after max attempts', async () => {
    const clock = new FakeClock();
    const dsns: Array<{ headers: Record<string, string>; body: string }> = [];
    const mta = createMta({
      clock,
      ids: new SequentialIds(),
      transport: new LoopbackTransport(() => 'deferred'),
      onDsn: (dsn) => {
        dsns.push(dsn);
      },
    });

    await mta.enqueue({ from: 'alice@acme.com', to: ['bob@beta.com'], headers, body: 'hello' });

    let lastOutcome = '';
    for (let i = 0; i < MAX_ATTEMPTS + 1; i++) {
      const reports = await mta.processDue();
      if (reports.length) lastOutcome = reports[0]!.outcome;
      clock.advance(50_000 * 1000); // jump far past any backoff window
    }

    expect(lastOutcome).toBe('bounced');
    expect(dsns).toHaveLength(1);
    expect(dsns[0]?.body).toContain('bob@beta.com');
    expect(dsns[0]?.headers.To).toBe('alice@acme.com');
  });
});
