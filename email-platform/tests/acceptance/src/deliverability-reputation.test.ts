import { describe, it, expect } from 'vitest';
import { createDeliverability, type BlocklistMonitor } from '@email-platform/deliverability';
import { createReputation } from '@email-platform/reputation';

/** SYS-DEL-001..007 deliverability + SYS-DEL-005/006 stream separation & blocklist. */
describe('Deliverability telemetry & suppression (SYS-DEL)', () => {
  it('flags a stream that breaches the spam-complaint gate (SYS-DEL-002/003)', () => {
    const svc = createDeliverability();
    svc.ingest({
      stream: 'bulk',
      sent: 1000,
      delivered: 900,
      bounced: 20,
      complaints: 9,
      dkimPass: 900,
      spfPass: 900,
      dmarcPass: 900,
    });
    expect(svc.spamRate('bulk')).toBeGreaterThanOrEqual(0.003);
    expect(svc.releaseStatus().blocked).toBe(true);
    expect(svc.releaseStatus().failing).toContain('bulk');
  });

  it('keeps transactional and bulk streams separated (SYS-DEL-005 / SYS-MTA-006)', () => {
    const svc = createDeliverability();
    svc.ingest({
      stream: 'transactional',
      sent: 1000,
      delivered: 999,
      bounced: 1,
      complaints: 0,
      dkimPass: 999,
      spfPass: 999,
      dmarcPass: 999,
    });
    svc.ingest({
      stream: 'bulk',
      sent: 1000,
      delivered: 800,
      bounced: 50,
      complaints: 8,
      dkimPass: 800,
      spfPass: 800,
      dmarcPass: 800,
    });
    const streams = svc
      .views()
      .map((v) => v.stream)
      .sort();
    expect(streams).toEqual(['bulk', 'transactional']);
    expect(svc.spamRate('transactional')).toBe(0);
  });

  it('auto-suppresses hard bounces & complaints and filters sendable recipients (SYS-DEL-004)', () => {
    const svc = createDeliverability();
    svc.processFeedback([
      { address: 'bounce@x.com', type: 'hard_bounce' },
      { address: 'angry@y.com', type: 'complaint' },
    ]);
    expect(svc.sendableRecipients(['bounce@x.com', 'angry@y.com', 'ok@z.com'])).toEqual([
      'ok@z.com',
    ]);
  });

  it('honors a one-click unsubscribe POST (SYS-DEL-007)', () => {
    const svc = createDeliverability();
    const headers = svc.unsubscribeHeaders('https://acme.example/u/abc');
    expect(headers['List-Unsubscribe-Post']).toContain('One-Click');
    expect(svc.handleOneClick('sub@x.com', 'List-Unsubscribe=One-Click')).toBe(true);
    expect(svc.sendableRecipients(['sub@x.com'])).toEqual([]);
  });

  it('surfaces blocklist listings from the monitor (SYS-DEL-006)', async () => {
    const monitor: BlocklistMonitor = {
      async listings() {
        return [{ entity: '203.0.113.10', blocklist: 'spamhaus-zen' }];
      },
    };
    const svc = createDeliverability({ blocklist: monitor });
    expect(await svc.blocklistListings()).toHaveLength(1);
  });
});

/** SYS-REP-003/005/006 warming + degradation pause. */
describe('Reputation warming & monitoring (SYS-REP)', () => {
  it('caps daily volume to the warming plan (SYS-REP-003)', () => {
    const svc = createReputation();
    svc.planWarming(50, 100000, 30);
    expect(svc.canSendVolume(1, 50)).toBe(true);
    expect(svc.canSendVolume(1, 100000)).toBe(false);
  });

  it('pauses sending when the complaint rate is exceeded (SYS-REP-005/006)', () => {
    const svc = createReputation();
    expect(svc.recordSample({ at: new Date(), complaintRate: 0.0005, score: 95 }).status).toBe(
      'sending',
    );
    const degraded = svc.recordSample({ at: new Date(), complaintRate: 0.004, score: 95 });
    expect(degraded.status).toBe('paused');
    expect(degraded.reason).toBe('complaint-rate-exceeded');
  });

  it('pauses sending on a sharp reputation-score drop (SYS-REP-006)', () => {
    const svc = createReputation();
    svc.recordSample({ at: new Date(), complaintRate: 0.0001, score: 95 });
    const dropped = svc.recordSample({ at: new Date(), complaintRate: 0.0001, score: 70 });
    expect(dropped.status).toBe('paused');
    expect(dropped.reason).toBe('reputation-score-degraded');
  });
});
