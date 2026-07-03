'use server';

import { revalidatePath } from 'next/cache';
import { platform } from './platform';
import { getActor } from './session';

export async function releaseQuarantine(id: string): Promise<void> {
  const actor = getActor();
  if (!actor) return;
  await platform.inbound.releaseQuarantine(id, actor.userId, 'released via admin console');
  revalidatePath('/quarantine');
}

export async function denyQuarantine(id: string): Promise<void> {
  const actor = getActor();
  if (!actor) return;
  await platform.inbound.denyQuarantine(id, actor.userId, 'denied via admin console');
  revalidatePath('/quarantine');
}
