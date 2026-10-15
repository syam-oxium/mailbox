'use server';

import { revalidatePath } from 'next/cache';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import type { ActionResult } from '@app/lib/action-types';
import type { ShareAccess } from '@email-platform/drive';
import { toShareLinkVM, type ShareLinkVM } from './drive-vm';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function refresh(): void {
  revalidatePath('/mail/drive');
  revalidatePath('/mail/drive/trash');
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

// ── Link sharing ────────────────────────────────────────────────────────────

/** Every action below answers with the node's full link list, so the dialog never re-fetches. */
export interface ShareLinksResult extends ActionResult {
  links: ShareLinkVM[];
}

const NO_LINKS: ShareLinkVM[] = [];

/**
 * Same auth + DomainError envelope as `run`, but the payload is the refreshed link list. Sharing
 * pages are not revalidated: links live in a dialog, and the listing behind it is unchanged.
 */
async function runShares(
  nodeId: string,
  handler: (actor: { email: string }) => Promise<string | undefined>,
): Promise<ShareLinksResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.', links: NO_LINKS };
  try {
    const message = await handler({ email: actor.email });
    const links = await platform.driveShares.listShareLinks({ email: actor.email }, nodeId);
    return { ok: true, ...(message ? { message } : {}), links: links.map(toShareLinkVM) };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error), links: NO_LINKS };
  }
}

/** Days → an absolute instant, resolved against the SERVER clock (never the browser's). */
function expiryFromDays(days: number | null): string | null {
  if (days === null) return null;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export async function listDriveShareLinks(nodeId: string): Promise<ShareLinksResult> {
  return runShares(nodeId, async () => undefined);
}

export async function createDriveShareLink(
  nodeId: string,
  options: { access: ShareAccess; password: string | null; expiresInDays: number | null },
): Promise<ShareLinksResult> {
  return runShares(nodeId, async (actor) => {
    await platform.driveShares.createShareLink(actor, nodeId, {
      access: options.access,
      password: options.password,
      expiresAt: expiryFromDays(options.expiresInDays),
    });
    return 'Link created.';
  });
}

export async function updateDriveShareLink(
  nodeId: string,
  shareId: string,
  patch: { access?: ShareAccess; password?: string | null; expiresInDays?: number | null },
): Promise<ShareLinksResult> {
  return runShares(nodeId, async (actor) => {
    await platform.driveShares.updateShareLink(actor, shareId, {
      ...(patch.access === undefined ? {} : { access: patch.access }),
      ...(patch.password === undefined ? {} : { password: patch.password }),
      ...(patch.expiresInDays === undefined
        ? {}
        : { expiresAt: expiryFromDays(patch.expiresInDays) }),
    });
    return 'Link updated.';
  });
}

export async function revokeDriveShareLink(
  nodeId: string,
  shareId: string,
): Promise<ShareLinksResult> {
  return runShares(nodeId, async (actor) => {
    await platform.driveShares.revokeShareLink(actor, shareId);
    return 'Link revoked — it no longer opens.';
  });
}

export async function deleteDriveShareLink(
  nodeId: string,
  shareId: string,
): Promise<ShareLinksResult> {
  return runShares(nodeId, async (actor) => {
    await platform.driveShares.deleteShareLink(actor, shareId);
    return 'Link removed.';
  });
}
