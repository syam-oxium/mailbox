'use server';

import { revalidatePath } from 'next/cache';
import { platform } from './platform';
import { getActor } from './session';

export async function releaseQuarantine(id: string): Promise<void> {
  const actor = getActor();
  if (!actor) return;
  // Reviewer identity is the actor's EMAIL — the platform's rosterProvider lists active admins by
  // email. (Passing actor.userId here used to guarantee a PermissionDenied: UUIDs never matched
  // the email-keyed roster.)
  await platform.inbound.releaseQuarantine(id, actor.email, 'released via admin console');
  revalidatePath('/quarantine');
}

export async function denyQuarantine(id: string): Promise<void> {
  const actor = getActor();
  if (!actor) return;
  await platform.inbound.denyQuarantine(id, actor.email, 'denied via admin console');
  revalidatePath('/quarantine');
}
