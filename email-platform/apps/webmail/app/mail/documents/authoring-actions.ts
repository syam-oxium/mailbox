'use server';

import { revalidatePath } from 'next/cache';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { documentActor } from '@app/lib/documents-actor';
import { clientContentPatch } from '@app/lib/patch-whitelist';
import type { ActionResult } from '@app/lib/action-types';
import type {
  Actor as AuthoringActor,
  BlockDocument,
  DocumentTheme,
  RecipientBinding,
  RecipientRole,
  VariableDef,
  VariableValues,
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

export interface CreateResult extends ActionResult {
  id?: string;
}

export async function createBlankDocument(title: string): Promise<CreateResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const doc = await platform.authoring.createBlank(actor, title.trim() || 'Untitled document');
    revalidatePath('/mail/documents/templates');
    return { ok: true, id: doc.id };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export async function createDocumentFromTemplate(templateId: string): Promise<CreateResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const doc = await platform.authoring.createFromTemplate(actor, templateId);
    return { ok: true, id: doc.id };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export interface SaveDocumentPatch {
  title?: string;
  content?: BlockDocument;
  variables?: VariableDef[];
  roles?: RecipientRole[];
  variableValues?: VariableValues;
  bindings?: RecipientBinding[];
  theme?: DocumentTheme | null;
}

/** Autosave the whole editor state (debounced client-side). */
export async function saveDocument(id: string, patch: SaveDocumentPatch): Promise<ActionResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    // Whitelist: a client payload must never smuggle a `stamp` snapshot (forged e-stamp page).
    await platform.authoring.updateDocument(actor, id, clientContentPatch(patch));
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export async function saveAsTemplate(documentId: string, title: string): Promise<CreateResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const tpl = await platform.authoring.saveAsTemplate(
      actor,
      documentId,
      title.trim() || undefined,
    );
    revalidatePath('/mail/documents/templates');
    return { ok: true, id: tpl.id, message: 'Saved to your templates.' };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export interface RevisionSummary {
  at: string;
  title: string;
  blocks: number;
  restoredFrom?: string;
}

export interface RevisionsResult extends ActionResult {
  revisions?: RevisionSummary[];
  /** What the head was last restored from, if unedited since. */
  restoredFrom?: string;
}

/** Draft version history, newest first (summaries only — content stays server-side). */
export async function listDocumentRevisions(id: string): Promise<RevisionsResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const doc = await platform.authoring.getDocument(actor, id);
    const revisions = [...(doc.revisions ?? [])]
      .reverse()
      .map((r) => ({
        at: r.at,
        title: r.title,
        blocks: r.content.length,
        ...(r.restoredFrom ? { restoredFrom: r.restoredFrom } : {}),
      }));
    return { ok: true, revisions, restoredFrom: doc.restoredFrom };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Append-only restore: snapshots the current head, then replaces it with the chosen revision. */
export async function restoreDocumentRevision(id: string, at: string): Promise<ActionResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.authoring.restoreRevision(actor, id, at);
    revalidatePath(`/mail/documents/editor/${id}`);
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export async function deleteAuthoredDocument(id: string): Promise<ActionResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.authoring.deleteDocument(actor, id);
    revalidatePath('/mail/documents/templates');
    return { ok: true, message: 'Draft deleted.' };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export async function deleteTemplate(id: string): Promise<ActionResult> {
  const actor = authoringActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    await platform.authoring.deleteTemplate(actor, id);
    revalidatePath('/mail/documents/templates');
    return { ok: true, message: 'Template deleted.' };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

// The render→send step lives in a Route Handler (app/api/documents/authoring/[id]/send) because
// @react-pdf/renderer needs the full React runtime that a Server Action's react-server graph lacks.
