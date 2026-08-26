'use server';

import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { documentActor } from '@app/lib/documents-actor';
import type { ActionResult } from '@app/lib/action-types';
import type {
  Actor as AuthoringActor,
  BlockDocument,
  LibraryItem,
} from '@email-platform/doc-authoring';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Session actor → authoring actor (the org-wide override mirrors documents.manage). */
function authoringActor(): AuthoringActor | null {
  const actor = getActor();
  if (!actor) return null;
  return { email: actor.email, canManageAll: documentActor(actor).canManageAll };
}

export interface LibraryListResult extends ActionResult {
  /** The caller's full item list after the action (plain serializable data). */
  items?: LibraryItem[];
}

/** Save the given blocks as a named, reusable library item; returns the refreshed list. */
export async function saveLibraryItem(
  name: string,
  content: BlockDocument,
): Promise<LibraryListResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.library.saveItem(actor, { name, content });
    const items = await platform.library.listItems(actor);
    return { ok: true, items, message: 'Saved to your library.' };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export async function listLibraryItems(): Promise<LibraryListResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    return { ok: true, items: await platform.library.listItems(actor) };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Delete one library item; returns the refreshed list. */
export async function deleteLibraryItem(id: string): Promise<LibraryListResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.library.deleteItem(actor, id);
    return { ok: true, items: await platform.library.listItems(actor) };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}
