import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { documentActor } from '@app/lib/documents-actor';
import { serveStoredBlob } from '@app/lib/doc-serving';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Download the sealed, fully-signed PDF of a completed envelope. */
export async function GET(
  request: Request,
  { params }: { params: { id: string; requestId: string } },
): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return new Response(null, { status: 401 });

  try {
    const blob = await platform.documents.getSignedBytes(
      documentActor(actor),
      params.id,
      params.requestId,
    );
    return serveStoredBlob(request, blob);
  } catch {
    return new Response(null, { status: 404 });
  }
}
