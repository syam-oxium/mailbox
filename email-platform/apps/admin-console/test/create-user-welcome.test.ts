import { describe, it, expect, vi, beforeEach } from 'vitest';

// createUser must attempt the per-organisation welcome mail AFTER provisioning, and a welcome
// failure must never fail (or hide) the creation itself — it is only noted in the message.

const createUserSvc = vi.fn(async (..._a: unknown[]) => ({
  id: 'u-new',
  email: 'jane@acme.com',
  displayName: 'Jane Doe',
  roles: ['user'],
}));
const setPassword = vi.fn(async () => {});
const deliverWelcomeMail = vi.fn(async (): Promise<'sent' | 'skipped' | 'failed'> => 'sent');

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@app/lib/session', () => ({
  getActor: () => ({ userId: 'admin-1', email: 'root@acme.com', roles: ['super_admin'] }),
  setSessionCookie: vi.fn(),
  clearSessionCookie: vi.fn(),
}));
vi.mock('@app/lib/welcome-mail', () => ({
  deliverWelcomeMail: (...a: unknown[]) => deliverWelcomeMail(...(a as [])),
}));
vi.mock('@app/lib/platform', () => ({
  platform: {
    identity: { service: { createUser: (...a: unknown[]) => createUserSvc(...a) } },
    credentials: { setPassword: (...a: unknown[]) => setPassword(...(a as [])) },
    sessions: { issue: vi.fn() },
  },
}));

import { createUser } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const VALID = {
  displayName: 'Jane Doe',
  localPart: 'jane',
  domain: 'acme.com',
  password: 'temp-password-1',
  designation: 'CTO',
};

describe('createUser → welcome email wiring', () => {
  beforeEach(() => {
    createUserSvc.mockClear();
    setPassword.mockClear();
    deliverWelcomeMail.mockClear();
    deliverWelcomeMail.mockResolvedValue('sent');
  });

  it('sends the welcome mail after provisioning, with the new user identity', async () => {
    const result = await createUser(EMPTY_RESULT, form(VALID));
    expect(result.ok).toBe(true);
    expect(deliverWelcomeMail).toHaveBeenCalledWith({
      email: 'jane@acme.com',
      displayName: 'Jane Doe',
      designation: 'CTO',
    });
    // Provisioning (credential set) happens before the welcome mail is attempted.
    expect(setPassword.mock.invocationCallOrder[0]!).toBeLessThan(
      deliverWelcomeMail.mock.invocationCallOrder[0]!,
    );
    expect(result.message).not.toContain('welcome email');
  });

  it('a failed welcome mail is noted but never fails the creation', async () => {
    deliverWelcomeMail.mockResolvedValueOnce('failed');
    const result = await createUser(EMPTY_RESULT, form(VALID));
    expect(result.ok).toBe(true);
    expect(result.password).toBeTruthy();
    expect(result.message).toContain('welcome email could not be delivered');
  });

  it('a skipped welcome mail (disabled / unconfigured) adds no noise', async () => {
    deliverWelcomeMail.mockResolvedValueOnce('skipped');
    const result = await createUser(EMPTY_RESULT, form(VALID));
    expect(result.ok).toBe(true);
    expect(result.message).not.toContain('welcome');
  });

  it('even a THROWING mailer cannot fail the creation', async () => {
    deliverWelcomeMail.mockRejectedValueOnce(new Error('boom'));
    const result = await createUser(EMPTY_RESULT, form(VALID));
    expect(result.ok).toBe(true);
    expect(result.message).toContain('welcome email could not be delivered');
  });
});
