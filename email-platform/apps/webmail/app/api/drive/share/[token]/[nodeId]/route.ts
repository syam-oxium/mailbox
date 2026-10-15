import { cookies } from 'next/headers';
import { platform, ensureSeeded } from '@app/lib/platform';
import { shareCookieName } from '@app/app/s/[token]/share-cookie';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** RFC 5987 encoding for non-ASCII filenames in Content-Disposition. */
function contentDisposition(filename: string): string {
  const fallback = filename.replace(/[^ -~]/g, '_').replace(/"/g, "'");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/**
 * PUBLIC download through a share link (SYS-DRV-002). Every gate is re-checked here — the link is
 * live, its password grant (if any) is valid, it allows downloads, and the requested node really
 * sits inside the shared subtree — because this route is reachable without a session and the page
 * that linked here proves nothing. Like the signed-in download, bytes are always served as an
 * attachment: Drive files are arbitrary uploads, and rendering one inline on this origin would be
 * an XSS surface. Any failure is a flat 404, so the link cannot be used to enumerate a Drive.
 */
export async function GET(
  _request: Request,
  { params }: { params: { token: string; nodeId: string } },
): Promise<Response> {
  await ensureSeeded();
  const grant = cookies().get(shareCookieName(params.token))?.value ?? null;

  try {
    const blob = await platform.driveShares.downloadShared(params.token, params.nodeId, { grant });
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
