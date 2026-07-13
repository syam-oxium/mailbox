import { platform } from './platform';
import { documentActor } from './documents-actor';
import type { Actor } from './session';
import type { Actor as AuthoringActor } from '@email-platform/doc-authoring';

/**
 * App-layer composition of the two document services (they never import each other). Renders an
 * authored document to PDF, creates a signable document in the documents service from those bytes,
 * opens a signature request for the roles that own fields, and records the link back on the
 * authored document. Returns the signing document id so the UI can deep-link into it.
 */
export async function sendAuthoredForSignature(
  actor: Actor,
  authoredDocId: string,
  opts: { message?: string; linkBase: string },
): Promise<{ signingDocumentId: string; requestCreated: boolean }> {
  const authoringActor: AuthoringActor = {
    email: actor.email,
    canManageAll: documentActor(actor).canManageAll,
  };
  const docActor = documentActor(actor);

  const authored = await platform.authoring.getDocument(authoringActor, authoredDocId);
  const signers = platform.authoring.signersFor(authored);

  // 1. Render the authored blocks to a PDF.
  const { bytes, title } = await platform.authoring.renderPdf(authoringActor, authoredDocId);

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
      signers: signers.map((s) => ({ email: s.email, name: s.name })),
      message: opts.message,
      linkBase: opts.linkBase,
    });
    requestCreated = true;
  }

  // 4. Record the bridge on the authored document and lock it from further edits.
  await platform.authoring.markSent(authoringActor, authoredDocId, created.id);
  return { signingDocumentId: created.id, requestCreated };
}
