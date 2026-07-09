'use server';

import { revalidatePath } from 'next/cache';
import { sanitizeEmailHtml } from '@email-platform/ui';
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

/** Rough plain-text alternative for HTML mail, for clients that prefer/require text parts. */
function textAlternative(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Send from a linked account via the SHARED composer (same board as the primary mailbox): rich
 * HTML body + file attachments, submitted with the same FormData contract as `sendMail` plus an
 * `accountId`. Relays through THAT account's SMTP server, so the mail genuinely comes from the
 * external address. Attachment bytes travel straight to SMTP and are never stored on our side.
 */
export async function sendExternalMail(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Not authenticated' };

  const accountId = text(formData, 'accountId');
  const to = recipients(text(formData, 'to'));
  const cc = recipients(text(formData, 'cc'));
  const bcc = recipients(text(formData, 'bcc'));
  const subject = text(formData, 'subject');
  // The compose body is rich HTML from the editor — sanitize before it leaves (same as sendMail).
  const html = sanitizeEmailHtml(String(formData.get('body') ?? ''));
  if (!accountId || to.length === 0) return { ok: false, message: 'Add at least one recipient.' };

  const attachments = [];
  for (const entry of formData.getAll('attachments')) {
    if (!(entry instanceof File) || entry.size === 0) continue;
    attachments.push({
      filename: entry.name || 'attachment',
      contentType: entry.type || 'application/octet-stream',
      bytes: new Uint8Array(await entry.arrayBuffer()),
    });
  }

  try {
    await platform.externalMail.sendFromAccount({
      ownerEmail: actor.email,
      id: accountId,
      mail: {
        to,
        ...(cc.length ? { cc } : {}),
        ...(bcc.length ? { bcc } : {}),
        subject,
        html,
        text: textAlternative(html),
        ...(attachments.length ? { attachments } : {}),
      },
    });
    return { ok: true, message: 'Message sent' };
  } catch (e) {
    return errorResult(e, 'Could not send the message.');
  }
}
