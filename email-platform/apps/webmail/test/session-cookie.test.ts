import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const set = vi.fn();

vi.mock('next/headers', () => ({
  cookies: () => ({ set, get: () => undefined, delete: vi.fn() }),
}));
vi.mock('@app/lib/platform', () => ({
  platform: { sessions: { verify: () => null } },
}));

import { setSessionCookie } from '@app/lib/session';

/** The `secure` attribute is the 3rd argument to cookies().set(name, value, opts). */
const lastSecure = (): boolean => set.mock.calls.at(-1)?.[2]?.secure;

describe('setSessionCookie — Secure attribute is config-driven', () => {
  const original = process.env.SESSION_COOKIE_SECURE;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => set.mockReset());
  afterEach(() => {
    process.env.SESSION_COOKIE_SECURE = original;
    (process.env as { NODE_ENV?: string }).NODE_ENV = originalNodeEnv;
  });

  it('defaults to Secure in production', () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = 'production';
    delete process.env.SESSION_COOKIE_SECURE;
    setSessionCookie('tok');
    expect(lastSecure()).toBe(true);
  });

  it('SESSION_COOKIE_SECURE=false forces insecure so cookies survive over plain HTTP', () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = 'production';
    process.env.SESSION_COOKIE_SECURE = 'false';
    setSessionCookie('tok');
    expect(lastSecure()).toBe(false);
  });

  it('SESSION_COOKIE_SECURE=true forces Secure even outside production', () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = 'development';
    process.env.SESSION_COOKIE_SECURE = 'true';
    setSessionCookie('tok');
    expect(lastSecure()).toBe(true);
  });

  it('defaults to insecure outside production', () => {
    (process.env as { NODE_ENV?: string }).NODE_ENV = 'development';
    delete process.env.SESSION_COOKIE_SECURE;
    setSessionCookie('tok');
    expect(lastSecure()).toBe(false);
  });
});
