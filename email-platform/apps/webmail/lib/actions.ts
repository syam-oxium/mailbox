'use server';

import { redirect } from 'next/navigation';
import { platform, ensureSeeded } from './platform';
import { setSessionCookie, clearSessionCookie } from './session';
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
  redirect('/mail');
}

export async function logout(): Promise<void> {
  clearSessionCookie();
  redirect('/login');
}
