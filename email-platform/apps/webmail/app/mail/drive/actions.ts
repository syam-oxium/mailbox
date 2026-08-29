'use server';

import { revalidatePath } from 'next/cache';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import type { ActionResult } from '@app/lib/action-types';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function refresh(): void {
  revalidatePath('/mail/drive');
  revalidatePath('/mail/drive/trash');
  revalidatePath('/mail/drive/search');
}

type Handler = (actor: { email: string }) => Promise<string | undefined>;

/** Auth + error envelope shared by every action below (same shape as the documents actions). */
async function run(handler: Handler): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const message = await handler({ email: actor.email });
    return { ok: true, message };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export async function createDriveFolder(
  parentId: string | null,
  name: string,
): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.drive.createFolder(actor, parentId, name);
    refresh();
    return 'Folder created.';
  });
}

export async function renameDriveNode(id: string, name: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.drive.rename(actor, id, name);
    refresh();
    return 'Renamed.';
  });
}

export async function moveDriveNode(id: string, parentId: string | null): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.drive.move(actor, id, parentId);
    refresh();
    return 'Moved.';
  });
}

export async function trashDriveNode(id: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.drive.trash(actor, id);
    refresh();
    return 'Moved to trash.';
  });
}

export async function restoreDriveNode(id: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.drive.restore(actor, id);
    refresh();
    return 'Restored.';
  });
}

export async function deleteDriveNodeForever(id: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.drive.deleteForever(actor, id);
    refresh();
    return 'Deleted forever.';
  });
}

export async function emptyDriveTrash(): Promise<ActionResult> {
  return run(async (actor) => {
    const removed = await platform.drive.emptyTrash(actor);
    refresh();
    return removed === 0 ? 'Trash is already empty.' : 'Trash emptied.';
  });
}
