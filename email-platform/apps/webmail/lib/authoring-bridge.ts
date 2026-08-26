import { platform } from './platform';
import { documentActor } from './documents-actor';
import { toStampInfo } from './estamp-snapshot';
import type { Actor } from './session';
import {
  fieldsForRole,
  prependPdf,
  type Actor as AuthoringActor,
  type FieldBlock,
} from '@email-platform/doc-authoring';
import type { SignerFieldSpec, SignerFieldType } from '@email-platform/documents';
import { ValidationError } from '@email-platform/domain-core';

/**
 * Authored field blocks → the envelope's denormalized field specs. Signature/initials are the
 * signing ceremony itself, not data fields; everything else is collected on the sign page and
 * printed on the certificate.
 */
function signerFieldSpecs(fields: FieldBlock[]): SignerFieldSpec[] {
  const DATA_TYPES: readonly SignerFieldType[] = ['text', 'date', 'checkbox', 'dropdown', 'radio'];
  return fields
    .filter((f) => (DATA_TYPES as readonly string[]).includes(f.fieldType))
    .map((f) => ({
      id: f.id,
      label: f.label,
      type: f.fieldType as SignerFieldType,
      required: f.required,
      ...(f.options ? { options: f.options } : {}),
    }));
}

/**
 * App-layer composition of the two document services (they never import each other). Renders an
 * authored document to PDF, creates a signable document in the documents service from those bytes,
 * opens a signature request for the roles that own fields, and records the link back on the
 * authored document. Returns the signing document id so the UI can deep-link into it.
 */
export async function sendAuthoredForSignature(
  actor: Actor,
  authoredDocId: string,
  opts: {
    message?: string;
    linkBase: string;
    expiresInDays?: number;
    reminders?: { firstAfterDays: number; repeatEveryDays?: number };
  },
): Promise<{ signingDocumentId: string; requestCreated: boolean }> {
  const authoringActor: AuthoringActor = {
    email: actor.email,
    canManageAll: documentActor(actor).canManageAll,
  };
  const docActor = documentActor(actor);

  let authored = await platform.authoring.getDocument(authoringActor, authoredDocId);

  // 0. A stamped agreement must carry a SETTLED stamp. Real-gateway acquisitions stay `pending`
  //    until the duty is paid — poll the provider once here (the only refresh trigger the flow
  //    needs) and refuse to render an unpaid instrument.
  if (authored.stamp && authored.stamp.status !== 'acquired') {
    const refreshed = await platform.estamping.refreshStamp(authoringActor, authored.stamp.stampId);
    authored = await platform.authoring.updateDocument(authoringActor, authoredDocId, {
      stamp: toStampInfo(refreshed),
    });
    if (refreshed.status === 'failed') {
      throw new ValidationError(
        `the e-stamp acquisition failed (${refreshed.failureReason ?? 'unknown reason'}) — acquire a new stamp`,
      );
    }
    if (refreshed.status !== 'acquired') {
      throw new ValidationError(
        'the e-stamp payment is still pending — complete the payment and try again',
      );
    }
  }

  const signers = platform.authoring.signersFor(authored);

  // 1. Render the authored blocks to a PDF (the renderer opens with the e-stamp certificate page
  //    when the document carries a stamp snapshot).
  const rendered = await platform.authoring.renderPdf(authoringActor, authoredDocId);
  const title = rendered.title;
  let bytes = rendered.bytes;

  // 1b. When the user uploaded their own e-stamp certificate PDF, its pages go in front of the
  //     rendered instrument (docs/adr/e-stamping-plan.md).
  if (authored.stamp?.hasUploadedDoc) {
    const stampDoc = await platform.estamping.getUploadedStampDoc(
      authoringActor,
      authored.stamp.stampId,
    );
    bytes = await prependPdf(stampDoc.bytes, bytes);
  }

  // 2. Create a signable document in the documents service from the rendered bytes.
  const created = await platform.documents.createDocument(docActor, title, {
    filename: `${title.replace(/[^\w.-]+/g, '_') || 'document'}.pdf`,
    contentType: 'application/pdf',
    bytes,
  });

  // 3. If any recipient owns a field and has an email, open a signature request (else it is a
  //    plain shareable/signable document the owner can send later from the Documents detail page).
  let requestCreated = false;
  if (signers.length > 0) {
    await platform.documents.createSignatureRequest(docActor, created.id, {
      signers: signers.map((s) => ({
        email: s.email,
        name: s.name,
        fields: signerFieldSpecs(fieldsForRole(authored.content, s.roleId)),
      })),
      message: opts.message,
      linkBase: opts.linkBase,
      expiresInDays: opts.expiresInDays,
      reminders: opts.reminders,
    });
    requestCreated = true;
  }

  // 4. Record the bridge on the authored document and lock it from further edits.
  await platform.authoring.markSent(authoringActor, authoredDocId, created.id);
  return { signingDocumentId: created.id, requestCreated };
}
