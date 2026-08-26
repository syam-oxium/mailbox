import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { authoringActorFor } from '@app/lib/authoring-actor';
import { serveStoredBlob } from '@app/lib/doc-serving';
import { isDomainError } from '@app/lib/domain-error';

// Draft preview/download: renders the persisted draft to PDF on demand (pdf-lib needs the Node
// runtime). Owner-only via the authoring service's own access check; serving policy (sandboxed
// CSP, attachment-on-navigation, size caps) comes from the shared doc-serving helper.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function GET(
  request: Request,
  { params }: { params: { id: string } },
): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return json({ error: 'Unauthenticated' }, 401);

  try {
    const rendered = await platform.authoring.renderPdf(authoringActorFor(actor), params.id);
    const filename = `${rendered.title.replace(/[^\w.-]+/g, '_') || 'document'}.pdf`;
    return serveStoredBlob(request, {
      bytes: rendered.bytes,
      contentType: 'application/pdf',
      filename,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Render failed';
    return json({ error: message }, isDomainError(error) ? 404 : 500);
  }
}
