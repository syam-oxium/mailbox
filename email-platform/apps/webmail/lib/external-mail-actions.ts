'use server';

import { revalidatePath } from 'next/cache';
import type { AddAccountInput, MailServerSettings } from '@email-platform/external-mailbox';
import { platform } from './platform';
import { getActor } from './session';
import type { ActionResult } from './action-types';

const PROVIDERS = ['gmail', 'outlook', 'yahoo', 'icloud', 'custom'] as const;
type Provider = (typeof PROVIDERS)[number];

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? '').trim();
}

/** Parse one host/port/secure triple from the custom-server section of the add form. */
function serverFrom(formData: FormData, prefix: string): MailServerSettings | undefined {
  const host = text(formData, `${prefix}Host`);
  if (!host) return undefined;
  const port = Number.parseInt(text(formData, `${prefix}Port`), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  return { host, port, secure: formData.get(`${prefix}Secure`) === 'on' };
}

/** Split a comma/semicolon-separated recipients field into individual addresses. */
function recipients(value: string): string[] {
  return value
    .split(/[,;]/)
    .map((r) => r.trim())
    .filter(Boolean);
}

function errorResult(e: unknown, fallback: string): ActionResult {
  return { ok: false, message: e instanceof Error ? e.message : fallback };
}

/**
 * Link another email account (SYS-EXT-001). Credentials are verified against the real IMAP + SMTP
 * servers before anything is stored, so a typo'd password fails here with a clear message.
 */
export async function addExternalAccount(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };

  const provider = text(formData, 'provider') as Provider;
  if (!PROVIDERS.includes(provider)) return { ok: false, message: 'Unknown provider.' };
  const accountEmail = text(formData, 'accountEmail');
  const password = String(formData.get('password') ?? '');
  if (!accountEmail || !password) {
    return { ok: false, message: 'Email address and password are required.' };
  }

  const input: AddAccountInput = {
    ownerEmail: actor.email,
    provider,
    accountEmail,
    password,
    ...(text(formData, 'displayName') ? { displayName: text(formData, 'displayName') } : {}),
    ...(provider === 'custom'
      ? { imap: serverFrom(formData, 'imap'), smtp: serverFrom(formData, 'smtp') }
      : {}),
  };

  try {
    const view = await platform.externalMail.addAccount(input);
    // Refresh the whole mail layout — the sidebar's "Other accounts" list lives there.
    revalidatePath('/mail', 'layout');
    return { ok: true, message: `${view.accountEmail} connected.` };
  } catch (e) {
    return errorResult(e, 'Could not connect the account.');
  }
}

/** Unlink an external account the signed-in user owns (ownership enforced in the service). */
export async function removeExternalAccount(id: string): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.externalMail.removeAccount({ ownerEmail: actor.email, id });
  } catch (e) {
    return errorResult(e, 'Could not remove the account.');
  }
  revalidatePath('/mail', 'layout');
  return { ok: true };
}

/** Send a plain-text message from a linked account through that account's own SMTP server. */
export async function sendExternalMail(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };

  const accountId = text(formData, 'accountId');
  const to = recipients(text(formData, 'to'));
  const cc = recipients(text(formData, 'cc'));
  const subject = text(formData, 'subject');
  const body = String(formData.get('body') ?? '').trim();
  if (!accountId || to.length === 0) return { ok: false, message: 'Add at least one recipient.' };
  if (!subject && !body) return { ok: false, message: 'Write a subject or a message.' };

  try {
    await platform.externalMail.sendFromAccount({
      ownerEmail: actor.email,
      id: accountId,
      mail: { to, ...(cc.length ? { cc } : {}), subject, text: body },
    });
    return { ok: true, message: 'Sent.' };
  } catch (e) {
    return errorResult(e, 'Could not send the message.');
  }
}
