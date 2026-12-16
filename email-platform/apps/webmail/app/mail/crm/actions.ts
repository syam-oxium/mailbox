'use server';

import { revalidatePath } from 'next/cache';
import { can } from '@email-platform/authn';
import { isWhatsAppCredentialKey } from '@email-platform/crm';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import type { ActionResult } from '@app/lib/action-types';
import type { ConversationStatus, DealStatus } from './crm-lib';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Every CRM action is team-scoped, so authentication is the only gate. */
function requireAgent(): string {
  const actor = getActor();
  if (!actor) throw new Error('Please sign in.');
  return actor.email;
}

// ------------------------------------------------------------------- inbox

export async function sendReplyAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const conversationId = String(formData.get('conversationId') ?? '');
  const text = String(formData.get('text') ?? '');
  try {
    const agentId = requireAgent();
    await platform.crm.inbox.sendText({ conversationId, agentId, text });
    revalidatePath('/mail/crm/inbox');
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: errorMessage(error) };
  }
}

export async function markConversationReadAction(conversationId: string): Promise<void> {
  requireAgent();
  await platform.crm.inbox.markRead(conversationId);
  revalidatePath('/mail/crm/inbox');
}

export async function setConversationStatusAction(
  conversationId: string,
  status: ConversationStatus,
): Promise<void> {
  requireAgent();
  await platform.crm.inbox.setStatus(conversationId, status);
  revalidatePath('/mail/crm/inbox');
}

/** Assigning with no agent id (or one's own, when already assigned) unassigns the thread. */
export async function assignConversationAction(
  conversationId: string,
  agentId: string | null,
): Promise<void> {
  requireAgent();
  await platform.crm.inbox.assign(conversationId, agentId);
  revalidatePath('/mail/crm/inbox');
}

// ---------------------------------------------------------------- contacts

export async function createContactAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  try {
    requireAgent();
    await platform.crm.contacts.createContact({
      phone: String(formData.get('phone') ?? ''),
      name: String(formData.get('name') ?? '') || undefined,
      email: String(formData.get('email') ?? '') || undefined,
      company: String(formData.get('company') ?? '') || undefined,
      notes: String(formData.get('notes') ?? '') || undefined,
    });
    revalidatePath('/mail/crm/contacts');
    return { ok: true, message: 'Contact added.' };
  } catch (error: unknown) {
    return { ok: false, message: errorMessage(error) };
  }
}

export async function updateContactAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const id = String(formData.get('id') ?? '');
  try {
    requireAgent();
    await platform.crm.contacts.updateContact(id, {
      phone: String(formData.get('phone') ?? ''),
      name: String(formData.get('name') ?? ''),
      email: String(formData.get('email') ?? ''),
      company: String(formData.get('company') ?? ''),
      notes: String(formData.get('notes') ?? ''),
    });
    revalidatePath('/mail/crm/contacts');
    return { ok: true, message: 'Contact updated.' };
  } catch (error: unknown) {
    return { ok: false, message: errorMessage(error) };
  }
}

export async function deleteContactAction(id: string): Promise<void> {
  requireAgent();
  await platform.crm.contacts.deleteContact(id);
  revalidatePath('/mail/crm/contacts');
}

// --------------------------------------------------------------- pipelines

export async function createPipelineAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  try {
    requireAgent();
    await platform.crm.pipelines.createPipeline(
      String(formData.get('name') ?? ''),
      String(formData.get('currency') ?? 'USD') || 'USD',
    );
    revalidatePath('/mail/crm/pipelines');
    return { ok: true, message: 'Pipeline created.' };
  } catch (error: unknown) {
    return { ok: false, message: errorMessage(error) };
  }
}

export async function createDealAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  try {
    requireAgent();
    const amount = Number(formData.get('value') ?? 0);
    if (!Number.isFinite(amount) || amount < 0) {
      return { ok: false, message: 'Enter a deal value of zero or more.' };
    }
    const contactId = String(formData.get('contactId') ?? '');
    await platform.crm.pipelines.createDeal({
      pipelineId: String(formData.get('pipelineId') ?? ''),
      stageId: String(formData.get('stageId') ?? '') || undefined,
      contactId: contactId || null,
      title: String(formData.get('title') ?? ''),
      // The form collects a major-unit amount; the domain stores minor units.
      valueMinor: Math.round(amount * 100),
    });
    revalidatePath('/mail/crm/pipelines');
    return { ok: true, message: 'Deal created.' };
  } catch (error: unknown) {
    return { ok: false, message: errorMessage(error) };
  }
}

export async function moveDealAction(dealId: string, stageId: string): Promise<void> {
  requireAgent();
  await platform.crm.pipelines.moveDeal(dealId, stageId);
  revalidatePath('/mail/crm/pipelines');
}

export async function setDealStatusAction(dealId: string, status: DealStatus): Promise<void> {
  requireAgent();
  await platform.crm.pipelines.setDealStatus(dealId, status);
  revalidatePath('/mail/crm/pipelines');
}

export async function deleteDealAction(dealId: string): Promise<void> {
  requireAgent();
  await platform.crm.pipelines.deleteDeal(dealId);
  revalidatePath('/mail/crm/pipelines');
}

// ---------------------------------------------------------------- settings

/** Round-trips the configured number to Meta — the "test connection" button in CRM settings. */
export async function verifyWhatsAppAction(): Promise<ActionResult> {
  try {
    requireAgent();
    const info = await platform.crm.verifyConnection();
    return {
      ok: true,
      message: `Connected to ${info.displayPhoneNumber}${info.verifiedName ? ` (${info.verifiedName})` : ''}.`,
    };
  } catch (error: unknown) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Credential changes are admin-only — unlike the rest of the CRM, which is team-scoped. */
function requireCrmSettingsAdmin(): void {
  const actor = getActor();
  if (!actor) throw new Error('Please sign in.');
  if (!can(actor.roles, 'crm.settings.manage')) {
    throw new Error('Only an admin can change the WhatsApp connection.');
  }
}

/**
 * Saves one WhatsApp credential from the settings page. The value is validated and persisted
 * server-side and never rendered back — the page only ever shows presence and a masked hint.
 */
export async function saveWhatsAppCredentialAction(
  key: string,
  value: string,
): Promise<ActionResult> {
  try {
    requireCrmSettingsAdmin();
    if (!isWhatsAppCredentialKey(key)) return { ok: false, message: 'Unknown credential.' };
    await platform.crmWhatsApp.save(key, value);
    revalidatePath('/mail/crm/settings');
    return { ok: true, message: 'Saved — in effect immediately, no restart needed.' };
  } catch (error: unknown) {
    return { ok: false, message: errorMessage(error) };
  }
}

/** Removes one saved credential; the matching WHATSAPP_* env var (if set) takes over again. */
export async function clearWhatsAppCredentialAction(key: string): Promise<ActionResult> {
  try {
    requireCrmSettingsAdmin();
    if (!isWhatsAppCredentialKey(key)) return { ok: false, message: 'Unknown credential.' };
    await platform.crmWhatsApp.clear(key);
    revalidatePath('/mail/crm/settings');
    return { ok: true, message: 'Cleared.' };
  } catch (error: unknown) {
    return { ok: false, message: errorMessage(error) };
  }
}
