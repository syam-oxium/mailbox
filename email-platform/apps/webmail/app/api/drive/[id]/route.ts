import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** RFC 5987 encoding for non-ASCII filenames in Content-Disposition. */
function contentDisposition(filename: string): string {
  const fallback = filename.replace(/[^ -~]/g, '_').replace(/"/g, "'");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/**
 * Drive file download. Ownership is enforced by the service (cross-owner ids read as not-found,
 * never leaking existence). Always served as an attachment: Drive files are arbitrary user
 * uploads, so rendering them inline on this origin would be an XSS surface.
 */
export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return new Response('Unauthenticated', { status: 401 });

  try {
    const blob = await platform.drive.download({ email: actor.email }, params.id);
    return new Response(new Uint8Array(blob.bytes), {
      status: 200,
      headers: {
        'Content-Type': blob.contentType || 'application/octet-stream',
        'Content-Disposition': contentDisposition(blob.filename),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
