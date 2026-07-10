'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { documentActor } from '@app/lib/documents-actor';
import { externalOriginFromHeaders } from '@app/lib/request-origin';
import type { ActionResult } from '@app/lib/action-types';
import type { ShareRole } from '@email-platform/documents';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function refresh(documentId: string): void {
  revalidatePath('/mail/documents');
  revalidatePath(`/mail/documents/${documentId}`);
}

type Handler = (actor: ReturnType<typeof documentActor>) => Promise<string | undefined>;

/** Auth + error envelope shared by every action below. */
async function run(handler: Handler): Promise<ActionResult> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const message = await handler(documentActor(actor));
    return { ok: true, message };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

export async function shareDocument(
  documentId: string,
  email: string,
  role: ShareRole,
): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.share(actor, documentId, email, role);
    refresh(documentId);
    return `Shared with ${email.trim().toLowerCase()}.`;
  });
}

export async function unshareDocument(documentId: string, email: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.unshare(actor, documentId, email);
    refresh(documentId);
    return 'Access removed.';
  });
}

export async function renameDocument(documentId: string, title: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.renameDocument(actor, documentId, title);
    refresh(documentId);
    return 'Renamed.';
  });
}

export async function lockDocument(documentId: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.lock(actor, documentId);
    refresh(documentId);
    return 'Checked out — only you can add versions until you check it in.';
  });
}

export async function unlockDocument(documentId: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.unlock(actor, documentId);
    refresh(documentId);
    return 'Checked in.';
  });
}

export async function deleteDocument(documentId: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.deleteDocument(actor, documentId);
    revalidatePath('/mail/documents');
    return 'Document deleted.';
  });
}

export async function requestApproval(
  documentId: string,
  approversCsv: string,
  message: string,
): Promise<ActionResult> {
  return run(async (actor) => {
    const approvers = approversCsv
      .split(/[,;\s]+/)
      .map((e) => e.trim())
      .filter(Boolean);
    await platform.documents.requestApproval(
      actor,
      documentId,
      approvers,
      message.trim() || undefined,
    );
    refresh(documentId);
    return 'Approval requested — the first approver has been emailed.';
  });
}

export async function decideApproval(
  documentId: string,
  decision: 'approved' | 'rejected',
  comment: string,
): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.decideApproval(
      actor,
      documentId,
      decision,
      comment.trim() || undefined,
    );
    refresh(documentId);
    return decision === 'approved' ? 'Approved.' : 'Rejected.';
  });
}

export async function createSignatureRequest(
  documentId: string,
  signers: Array<{ email: string; name?: string }>,
  message: string,
): Promise<ActionResult> {
  return run(async (actor) => {
    const linkBase = externalOriginFromHeaders(headers());
    await platform.documents.createSignatureRequest(actor, documentId, {
      signers,
      message: message.trim() || undefined,
      linkBase,
    });
    refresh(documentId);
    return 'Sent for signature — the first signer has been emailed a signing link.';
  });
}

export async function cancelSignatureRequest(
  documentId: string,
  requestId: string,
): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.cancelSignatureRequest(actor, documentId, requestId);
    refresh(documentId);
    return 'Signature request cancelled.';
  });
}

/** Owner retry when all signatures were collected but stamping/sealing failed. */
export async function retrySeal(documentId: string, requestId: string): Promise<ActionResult> {
  return run(async (actor) => {
    await platform.documents.retryFinalize(actor, documentId, requestId);
    refresh(documentId);
    return 'Sealed — the signed document is ready.';
  });
}
