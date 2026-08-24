'use server';

import { revalidatePath } from 'next/cache';
import type { NotificationCategories, PromptChoice } from '@email-platform/notifications';
import { getActor } from './session';
import { platform } from './platform';

/**
 * Server actions for the browser-notification prompt (CAP-NTF). The user's answer is stored against
 * their ACCOUNT, so "Don't ask again" follows them to every device instead of being re-asked on the
 * next browser. Identity always comes from the session — never from the client — so one user can
 * never write another's preference.
 */

const CHOICES: readonly PromptChoice[] = ['enabled', 'dismissed', 'never'];

export async function recordNotificationChoice(
  choice: PromptChoice,
): Promise<{ ok: boolean; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  if (!CHOICES.includes(choice)) return { ok: false, message: 'Unknown choice.' };
  try {
    await platform.notifications.recordChoice(actor.email, choice);
    return { ok: true };
  } catch {
    return { ok: false, message: 'Could not save your notification preference.' };
  }
}

export async function setNotificationCategories(
  patch: Partial<NotificationCategories>,
): Promise<{ ok: boolean; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.notifications.setCategories(actor.email, patch);
    revalidatePath('/mail/settings');
    return { ok: true };
  } catch {
    return { ok: false, message: 'Could not save your notification settings.' };
  }
}
