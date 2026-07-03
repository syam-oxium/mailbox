'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Role } from '@email-platform/contracts';
import { platform } from './platform';
import { getActor, setSessionCookie, clearSessionCookie } from './session';
import type { ActionResult } from './action-types';

function issueSessionFor(
  userId: string,
  email: string,
  roles: Role[],
  phishingResistant: boolean,
): void {
  const session = platform.sessions.issue({ userId, email, roles, phishingResistant });
  setSessionCookie(session.token);
}

/** UI-ADM-005: complete the genesis first-run, sign the new super-admin in, go to the console. */
export async function runGenesis(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const password = String(formData.get('password') ?? '');
    if (password.length < 8) {
      return { ok: false, message: 'Choose an admin password of at least 8 characters.' };
    }
    const admin = await platform.identity.service.bootstrapGenesis({
      email: String(formData.get('email') ?? ''),
      displayName: String(formData.get('displayName') ?? ''),
      phishingResistant2sv: formData.get('factor') === 'on',
      recoveryContact: String(formData.get('recoveryContact') ?? ''),
    });
    await platform.credentials.setPassword(admin.email, password);
    issueSessionFor(admin.id, admin.email, admin.roles, admin.phishingResistant2sv);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Genesis failed' };
  }
  redirect('/dashboard');
}

export async function login(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const users = await platform.identity.service.listUsers();
  const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  // Generic message either way — never reveal whether the address exists (anti-enumeration).
  if (!user || user.status !== 'active' || !(await platform.credentials.verify(email, password))) {
    return { ok: false, message: 'Invalid email or password.' };
  }
  issueSessionFor(user.id, user.email, user.roles, user.phishingResistant2sv);
  redirect('/dashboard');
}

export async function logout(): Promise<void> {
  clearSessionCookie();
  redirect('/login');
}

export async function createUser(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const roleValue = String(formData.get('role') ?? 'user') as Role;
    const password = String(formData.get('password') ?? '');
    if (password.length < 8) {
      return { ok: false, message: 'Set an initial password of at least 8 characters.' };
    }
    const created = await platform.identity.service.createUser(actor, {
      email: String(formData.get('email') ?? ''),
      displayName: String(formData.get('displayName') ?? ''),
      roles: [roleValue],
    });
    await platform.credentials.setPassword(created.email, password);
    revalidatePath('/users');
    return { ok: true, message: `Mailbox created for ${created.email}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not create user' };
  }
}

export async function startDomainVerification(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const reg = await platform.identity.service.startDomainVerification(
      actor,
      String(formData.get('domain') ?? ''),
    );
    revalidatePath('/domains');
    return { ok: true, message: `Publish TXT "email-platform-site-verification=${reg.token}"` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not start verification' };
  }
}

export async function checkDomain(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    const { records, allVerified } = await platform.identity.service.checkDnsRecords(
      actor,
      String(formData.get('domain') ?? ''),
    );
    const ok = records.filter((r) => r.status === 'verified').length;
    revalidatePath('/domains');
    return {
      ok: allVerified,
      message: allVerified
        ? `All ${records.length} records verified.`
        : `${ok}/${records.length} records verified — see the table for details.`,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not check records' };
  }
}

export async function updatePolicy(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };
  try {
    await platform.admin.updatePolicy(actor, {
      sendingMode: String(formData.get('sendingMode') ?? 'relay') as 'relay' | 'direct',
      dmarcRejectEnforced: formData.get('dmarcRejectEnforced') === 'on',
      externalBannerEnabled: formData.get('externalBannerEnabled') === 'on',
    });
    revalidatePath('/policy');
    return { ok: true, message: 'Policy saved.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not update policy' };
  }
}
