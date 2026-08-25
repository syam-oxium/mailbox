import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  captureError,
  flushSentry,
  resetSentryForTests,
  sentryEnabled,
  sentryOptions,
  useSentry,
} from './sentry';
import { initNodeSentry, pseudonymousUserId } from './sentry-node';
import { SECRET_PLACEHOLDER } from './scrub';

const DSN = 'https://publickey@sentry.example.com/1';

beforeEach(() => resetSentryForTests());
afterEach(() => {
  resetSentryForTests();
  vi.restoreAllMocks();
});

describe('observability/sentry — gating', () => {
  it('is off without a DSN and on with one', () => {
    expect(sentryEnabled(undefined)).toBe(false);
    expect(sentryEnabled('   ')).toBe(false);
    expect(sentryEnabled(DSN)).toBe(true);
  });

  it('initNodeSentry is an inert no-op with no DSN', async () => {
    await expect(initNodeSentry({ serviceName: 'test', dsn: '' })).resolves.toBe(false);
  });
});

describe('observability/sentry — options', () => {
  const opts = () => sentryOptions({ serviceName: 'inbound', dsn: DSN });

  it('tags every event with the service and disables Sentry tracing', () => {
    expect(opts()).toMatchObject({
      dsn: DSN,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      skipOpenTelemetrySetup: true,
      initialScope: { tags: { service: 'inbound' } },
    });
  });

  it('routes outbound events through the scrubber', () => {
    const beforeSend = opts().beforeSend as (e: unknown) => { extra?: unknown };
    expect(beforeSend({ extra: { token: 'abc' } }).extra).toEqual({ token: SECRET_PLACEHOLDER });
  });

  it('ignores client-disconnect noise', () => {
    const ignored = opts().ignoreErrors as RegExp[];
    expect(ignored.some((r) => r.test('read ECONNRESET'))).toBe(true);
    expect(ignored.some((r) => r.test('NEXT_REDIRECT'))).toBe(true);
    expect(ignored.some((r) => r.test('mailbox write failed'))).toBe(false);
  });
});

describe('observability/sentry — capture', () => {
  it('logs even when Sentry is disabled, and never throws', () => {
    const stderr = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    expect(() => captureError(new Error('boom'), { service: 'x' })).not.toThrow();
    expect(stderr).toHaveBeenCalled();
  });

  it('forwards to an injected SDK', () => {
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const captureException = vi.fn().mockReturnValue('id');
    useSentry({ captureException, flush: async () => true });
    const err = new Error('boom');
    captureError(err, { service: 'x' });
    expect(captureException).toHaveBeenCalledWith(err, { extra: { service: 'x' } });
  });

  it('survives an SDK that throws', () => {
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    useSentry({
      captureException: () => {
        throw new Error('reporter down');
      },
      flush: async () => true,
    });
    expect(() => captureError(new Error('boom'))).not.toThrow();
  });

  it('flush resolves even when the SDK rejects', async () => {
    useSentry({ captureException: () => 'id', flush: async () => Promise.reject(new Error('no')) });
    await expect(flushSentry(1)).resolves.toBeUndefined();
  });
});

describe('observability/sentry — pseudonymous ids', () => {
  it('is stable, case-insensitive and not the address', () => {
    const a = pseudonymousUserId('Alice@Acme.com', 'salt');
    expect(a).toBe(pseudonymousUserId('alice@acme.com', 'salt'));
    expect(a).not.toContain('alice');
    expect(a).not.toBe(pseudonymousUserId('bob@acme.com', 'salt'));
  });

  it('differs between deployments (salted by DSN)', () => {
    expect(pseudonymousUserId('a@b.com', 'salt-1')).not.toBe(
      pseudonymousUserId('a@b.com', 'salt-2'),
    );
  });
});
