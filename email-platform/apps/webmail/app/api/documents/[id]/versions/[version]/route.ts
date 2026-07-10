import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { documentActor } from '@app/lib/documents-actor';
import { serveStoredBlob } from '@app/lib/doc-serving';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Download one stored version. Authz inside the service (view right → 404, never 403). */
export async function GET(
  request: Request,
  { params }: { params: { id: string; version: string } },
): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return new Response(null, { status: 401 });

  const version = Number(params.version);
  if (!Number.isInteger(version) || version < 1) return new Response(null, { status: 404 });

  try {
    const blob = await platform.documents.getVersionBytes(documentActor(actor), params.id, version);
    return serveStoredBlob(request, blob);
  } catch {
    return new Response(null, { status: 404 });
  }
}
