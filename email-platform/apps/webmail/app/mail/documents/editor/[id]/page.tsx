import { notFound } from 'next/navigation';
import { platform, ensureSeeded } from '@app/lib/platform';
import { currentAuthoringActor } from '@app/lib/authoring-actor';
import { DocumentEditor } from './document-editor';

export const dynamic = 'force-dynamic';

export default async function DocumentEditorPage({ params }: { params: { id: string } }) {
  await ensureSeeded();
  const actor = currentAuthoringActor();

  let doc;
  try {
    doc = await platform.authoring.getDocument(actor, params.id);
  } catch {
    notFound();
  }

  return (
    <DocumentEditor
      id={doc.id}
      title={doc.title}
      status={doc.status}
      signingDocumentId={doc.signingDocumentId}
      content={doc.content}
      variables={doc.variables}
      variableValues={doc.variableValues}
      roles={doc.roles}
      bindings={doc.bindings}
      stamp={doc.stamp ?? null}
      theme={doc.theme ?? null}
      createdAt={doc.createdAt}
      updatedAt={doc.updatedAt}
    />
  );
}
