'use server';

import { revalidatePath } from 'next/cache';
import { reviewQuarantineEntry, type ReviewResult } from './quarantine-client';
import { getActor } from './session';

/**
 * Quarantine review actions. Reviews run against the WEBMAIL-owned durable quarantine via
 * quarantine-client (release genuinely re-delivers there); reviewer identity is the actor's EMAIL —
 * webmail's roster lists active admins by email, derived from the live directory. Authorization is
 * enforced by the owning service, not here; a refusal comes back as `{ok:false}` for the UI.
 */

export async function releaseQuarantine(id: string): Promise<ReviewResult> {
  const actor = getActor();
  if (!actor) return { ok: false, error: 'not signed in' };
  const result = await reviewQuarantineEntry(
    'release',
    id,
    actor.email,
    'released via admin console',
  );
  revalidatePath('/quarantine');
  return result;
}

export async function denyQuarantine(id: string): Promise<ReviewResult> {
  const actor = getActor();
  if (!actor) return { ok: false, error: 'not signed in' };
  const result = await reviewQuarantineEntry('deny', id, actor.email, 'denied via admin console');
  revalidatePath('/quarantine');
  return result;
}
