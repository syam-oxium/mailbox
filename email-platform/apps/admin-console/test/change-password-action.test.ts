import { describe, it, expect, vi, beforeEach } from 'vitest';

const setPassword = vi.fn(async (..._a: unknown[]) => {});
const completePasswordChange = vi.fn(async (..._a: unknown[]) => ({}));
const redirect = vi.fn((_path: string) => {
  throw new Error('NEXT_REDIRECT');
});
let actor: { userId: string; email: string } | null = { userId: 'u1', email: 'jane@acme.com' };

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: (p: string) => redirect(p) }));
vi.mock('@app/lib/session', () => ({
  getActor: () => actor,
  setSessionCookie: vi.fn(),
  clearSessionCookie: vi.fn(),
}));
vi.mock('@app/lib/platform', () => ({
  platform: {
    credentials: { setPassword: (...a: unknown[]) => setPassword(...a) },
    identity: {
      service: { completePasswordChange: (...a: unknown[]) => completePasswordChange(...a) },
    },
  },
}));

import { changePassword } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe('changePassword action (forced first-login change)', () => {
  beforeEach(() => {
    setPassword.mockClear();
    completePasswordChange.mockClear();
    redirect.mockClear();
    actor = { userId: 'u1', email: 'jane@acme.com' };
  });

  it('rejects a password shorter than 8 characters', async () => {
    const result = await changePassword(
      EMPTY_RESULT,
      form({ password: 'short', confirm: 'short' }),
    );
    expect(result.ok).toBe(false);
    expect(setPassword).not.toHaveBeenCalled();
  });

  it('rejects a mismatched confirmation', async () => {
    const result = await changePassword(
      EMPTY_RESULT,
      form({ password: 'longenough1', confirm: 'different11' }),
    );
    expect(result.ok).toBe(false);
    expect(setPassword).not.toHaveBeenCalled();
  });

  it('updates the credential, clears the flag, and redirects to the dashboard', async () => {
    await expect(
      changePassword(EMPTY_RESULT, form({ password: 'newpass12', confirm: 'newpass12' })),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(setPassword).toHaveBeenCalledWith('jane@acme.com', 'newpass12');
    expect(completePasswordChange).toHaveBeenCalledWith('u1');
    expect(redirect).toHaveBeenCalledWith('/dashboard');
  });

  it('refuses when there is no authenticated actor', async () => {
    actor = null;
    const result = await changePassword(
      EMPTY_RESULT,
      form({ password: 'newpass12', confirm: 'newpass12' }),
    );
    expect(result.ok).toBe(false);
    expect(setPassword).not.toHaveBeenCalled();
  });
});
