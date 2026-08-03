'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import type { ActionResult } from '@app/lib/action-types';
import type {
  CreateProjectInput,
  CycleInput,
  ModuleInput,
  UpdateProjectPatch,
} from '@email-platform/tasks';
import type { CreateItemInput, RelationType, StateGroup } from './work-lib';
import { loadItemDetail } from './work-vm';
import type { ItemDetailVM } from './work-lib';

function requireActor(): string {
  const actor = getActor();
  if (!actor) throw new Error('Please sign in.');
  return actor.email;
}

function fail(error: unknown): ActionResult {
  return { ok: false, message: error instanceof Error ? error.message : 'Something went wrong.' };
}

/** Every mutation revalidates the whole section — all views project item data. */
function refresh(): void {
  revalidatePath('/mail/tasks', 'layout');
}

// ------------------------------------------------------------------ projects

export async function createProjectAction(input: CreateProjectInput): Promise<ActionResult> {
  try {
    const actor = requireActor();
    const project = await platform.work.createProject(actor, input);
    refresh();
    return { ok: true, message: project.id };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function updateProjectAction(
  projectId: string,
  patch: UpdateProjectPatch,
): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.updateProject(projectId, patch);
    refresh();
    return { ok: true, message: 'Project updated.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function archiveProjectAction(projectId: string): Promise<void> {
  requireActor();
  await platform.work.archiveProject(projectId);
  refresh();
  redirect('/mail/tasks');
}

export async function deleteProjectAction(projectId: string): Promise<void> {
  requireActor();
  await platform.work.deleteProject(projectId);
  refresh();
  redirect('/mail/tasks');
}

// --------------------------------------------------------------------- items

export async function createItemAction(
  projectId: string,
  input: CreateItemInput,
): Promise<ActionResult> {
  try {
    const actor = requireActor();
    const item = await platform.work.createItem(actor, projectId, {
      ...input,
      title: input.title ?? '',
    });
    refresh();
    return { ok: true, message: item.id };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function updateItemAction(
  itemId: string,
  patch: CreateItemInput,
): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.updateItem(actor, itemId, patch);
    refresh();
    return { ok: true, message: 'Updated.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function deleteItemAction(itemId: string): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.deleteItem(itemId);
    refresh();
    return { ok: true, message: 'Deleted.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function archiveItemAction(itemId: string): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.archiveItem(actor, itemId);
    refresh();
    return { ok: true, message: 'Archived.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function restoreItemAction(itemId: string): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.restoreItem(actor, itemId);
    refresh();
    return { ok: true, message: 'Restored.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

/** Peek panel data fetcher (server action used as an RPC — no mutation, no revalidate). */
export async function getItemDetailAction(itemId: string): Promise<ItemDetailVM | null> {
  if (!getActor()) return null;
  try {
    return await loadItemDetail(itemId);
  } catch {
    return null;
  }
}

// -------------------------------------------------------- relations + links

export async function addRelationAction(
  itemId: string,
  type: RelationType,
  otherId: string,
): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.addRelation(actor, itemId, type, otherId);
    refresh();
    return { ok: true, message: 'Relation added.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function removeRelationAction(
  itemId: string,
  type: RelationType,
  otherId: string,
): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.removeRelation(actor, itemId, type, otherId);
    refresh();
    return { ok: true, message: 'Relation removed.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function addLinkAction(
  itemId: string,
  input: { url: string; title?: string },
): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.addLink(actor, itemId, input);
    refresh();
    return { ok: true, message: 'Link added.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function removeLinkAction(itemId: string, linkId: string): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.removeLink(actor, itemId, linkId);
    refresh();
    return { ok: true, message: 'Link removed.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

// ------------------------------------------------------------------ comments

export async function addCommentAction(itemId: string, body: string): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.addComment(actor, itemId, body);
    refresh();
    return { ok: true, message: 'Comment added.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function editCommentAction(commentId: string, body: string): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.editComment(actor, commentId, body);
    refresh();
    return { ok: true, message: 'Comment updated.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function deleteCommentAction(commentId: string): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.deleteComment(actor, commentId);
    refresh();
    return { ok: true, message: 'Comment deleted.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

// -------------------------------------------------------------------- states

export async function createStateAction(
  projectId: string,
  input: { name: string; group: StateGroup; color?: string },
): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.createState(projectId, input);
    refresh();
    return { ok: true, message: 'State added.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function updateStateAction(
  stateId: string,
  patch: { name?: string; color?: string },
): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.updateState(stateId, patch);
    refresh();
    return { ok: true, message: 'State updated.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function deleteStateAction(stateId: string): Promise<ActionResult> {
  try {
    const actor = requireActor();
    await platform.work.deleteState(actor, stateId);
    refresh();
    return { ok: true, message: 'State deleted.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function setDefaultStateAction(stateId: string): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.setDefaultState(stateId);
    refresh();
    return { ok: true, message: 'Default state set.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

// -------------------------------------------------------------------- labels

export async function createLabelAction(
  projectId: string,
  input: { name: string; color?: string },
): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.createLabel(projectId, input);
    refresh();
    return { ok: true, message: 'Label added.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function updateLabelAction(
  labelId: string,
  patch: { name?: string; color?: string },
): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.updateLabel(labelId, patch);
    refresh();
    return { ok: true, message: 'Label updated.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function deleteLabelAction(labelId: string): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.deleteLabel(labelId);
    refresh();
    return { ok: true, message: 'Label deleted.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

// -------------------------------------------------------- cycles + modules

export async function createCycleAction(
  projectId: string,
  input: CycleInput,
): Promise<ActionResult> {
  try {
    const actor = requireActor();
    const cycle = await platform.work.createCycle(actor, projectId, input);
    refresh();
    return { ok: true, message: cycle.id };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function updateCycleAction(cycleId: string, input: CycleInput): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.updateCycle(cycleId, input);
    refresh();
    return { ok: true, message: 'Cycle updated.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function deleteCycleAction(cycleId: string): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.deleteCycle(cycleId);
    refresh();
    return { ok: true, message: 'Cycle deleted.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function createModuleAction(
  projectId: string,
  input: ModuleInput,
): Promise<ActionResult> {
  try {
    const actor = requireActor();
    const module = await platform.work.createModule(actor, projectId, input);
    refresh();
    return { ok: true, message: module.id };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function updateModuleAction(
  moduleId: string,
  input: ModuleInput,
): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.updateModule(moduleId, input);
    refresh();
    return { ok: true, message: 'Module updated.' };
  } catch (error: unknown) {
    return fail(error);
  }
}

export async function deleteModuleAction(moduleId: string): Promise<ActionResult> {
  try {
    requireActor();
    await platform.work.deleteModule(moduleId);
    refresh();
    return { ok: true, message: 'Module deleted.' };
  } catch (error: unknown) {
    return fail(error);
  }
}
