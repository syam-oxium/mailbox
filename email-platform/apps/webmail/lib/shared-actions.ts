'use server';

import { revalidatePath } from 'next/cache';
import type { WorkflowState } from '@email-platform/shared-mailbox';
import { platform } from './platform';
import { getActor } from './session';

export async function assignToMe(conversationId: string): Promise<void> {
  const actor = getActor();
  if (!actor) return;
  await platform.shared.assign(platform.owner, conversationId, platform.owner);
  revalidatePath('/mail/shared');
}

export async function autoAssign(conversationId: string): Promise<void> {
  if (!getActor()) return;
  await platform.shared.autoAssign(platform.owner, conversationId);
  revalidatePath('/mail/shared');
}

export async function setState(conversationId: string, state: WorkflowState): Promise<void> {
  if (!getActor()) return;
  await platform.shared.transition(platform.owner, conversationId, state);
  revalidatePath('/mail/shared');
}

/** Simulate a second agent opening the same conversation to surface collision detection. */
export async function simulateCollision(conversationId: string): Promise<boolean> {
  if (!getActor()) return false;
  await platform.shared.startActivity(platform.owner, conversationId, 'replying');
  return platform.shared.startActivity('agent@acme.com', conversationId, 'replying');
}
