import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import { createDeliverability, computeView, buildUnsubscribeHeaders } from '../../src/index';

const clock = () => new FakeClock(new Date('2026-01-01T00:00:00Z'));

describe('deliverability / telemetry views (SYS-DEL-001/002/003)', () => {
  it('computes spam/bounce/delivery rates and blocks release on failing compliance', () => {
    const healthy = computeView({
      stream: 'transactional',
      sent: 1000,
      delivered: 990,
      bounced: 10,
      complaints: 0,
      dkimPass: 990,
      spfPass: 990,
      dmarcPass: 990,
    });
    expect(healthy.compliancePass).toBe(true);
    expect(healthy.spamWithinTarget).toBe(true);

    const svc = createDeliverability({ clock: clock() });
    svc.ingest({
      stream: 'bulk',
      sent: 1000,
      delivered: 1000,
      bounced: 5,
      complaints: 8, // 0.8% > 0.30% hard limit
      dkimPass: 1000,
      spfPass: 1000,
      dmarcPass: 1000,
    });
    const status = svc.releaseStatus();
    expect(status.blocked).toBe(true);
    expect(status.failing).toContain('bulk');
  });
});

describe('deliverability / suppression (SYS-DEL-004)', () => {
  it('auto-suppresses hard bounces and complaints and filters future sends', () => {
    const svc = createDeliverability({ clock: clock() });
    svc.processFeedback([
      { address: 'bounce@x.com', type: 'hard_bounce' },
      { address: 'angry@y.com', type: 'complaint' },
    ]);
    const sendable = svc.sendableRecipients(['bounce@x.com', 'ok@z.com', 'angry@y.com']);
    expect(sendable).toEqual(['ok@z.com']);
  });
});

describe('deliverability / one-click unsubscribe (SYS-DEL-007)', () => {
  it('builds RFC 8058 headers and honors a valid one-click POST', () => {
    const headers = buildUnsubscribeHeaders('https://acme.com/u/abc', 'unsub@acme.com');
    expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(() => buildUnsubscribeHeaders('http://insecure')).toThrow();

    const svc = createDeliverability({ clock: clock() });
    expect(svc.handleOneClick('reader@x.com', 'List-Unsubscribe=One-Click')).toBe(true);
    expect(svc.suppression.isSuppressed('reader@x.com')).toBe(true);
    expect(svc.handleOneClick('reader2@x.com', 'garbage')).toBe(false);
  });
});
