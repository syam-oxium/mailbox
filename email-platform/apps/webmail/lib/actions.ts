'use server';

import { redirect } from 'next/navigation';
import type { UserId } from '@email-platform/domain-core';
import { platform, ensureSeeded } from './platform';
import { getActor, setSessionCookie, clearSessionCookie } from './session';
import type { ActionResult } from './action-types';

export async function login(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await ensureSeeded();
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const users = await platform.identity.service.listUsers();
  const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  // Generic message either way — never reveal whether the address exists (anti-enumeration).
  if (!user || user.status !== 'active' || !(await platform.credentials.verify(email, password))) {
    return { ok: false, message: 'Invalid email or password.' };
  }
  const session = platform.sessions.issue({
    userId: user.id,
    email: user.email,
    roles: user.roles,
    phishingResistant: user.phishingResistant2sv,
  });
  setSessionCookie(session.token);
  // Provisioned/reset accounts must set a fresh password before reaching the mailbox.
  redirect(user.mustChangePassword === true ? '/change-password' : '/mail');
}

export async function logout(): Promise<void> {
  clearSessionCookie();
  redirect('/login');
}

/**
 * Self-serve forced password change. The caller proved identity via their own session; we update the
 * shared credential store, clear the forced-change flag on the shared identity record, then send the
 * user into their mailbox.
 */
export async function changePassword(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (password.length < 8) {
    return { ok: false, message: 'Choose a new password of at least 8 characters.' };
  }
  if (password !== confirm) {
    return { ok: false, message: 'The two passwords do not match.' };
  }
  try {
    await platform.credentials.setPassword(actor.email, password);
    await platform.identity.service.completePasswordChange(actor.userId as UserId);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not change password' };
  }
  redirect('/mail');
}
