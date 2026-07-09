'use server';

import { revalidatePath } from 'next/cache';
import { platform } from './platform';
import { getActor } from './session';
import type { ActionResult } from './action-types';

/**
 * Disconnect an external calendar the signed-in user owns (SYS-CAL-009). Ownership is enforced in the
 * service, so a user can never remove someone else's connection.
 */
export async function removeCalendarConnection(id: string): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.externalCalendar.removeConnection({ ownerEmail: actor.email, id });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Could not disconnect.' };
  }
  revalidatePath('/mail/calendar');
  return { ok: true };
}
