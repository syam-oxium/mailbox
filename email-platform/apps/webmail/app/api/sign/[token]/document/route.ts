import { platform, ensureSeeded } from '@app/lib/platform';
import { serveStoredBlob } from '@app/lib/doc-serving';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TOKEN = /^[A-Za-z0-9_-]{20,128}$/;

/**
 * The document a signer token may see: the source version while signing is in flight, the sealed
 * PDF once completed. Token-only auth (public link); same hardened serving as the mail attachments.
 */
export async function GET(
  request: Request,
  { params }: { params: { token: string } },
): Promise<Response> {
  await ensureSeeded();
  if (!TOKEN.test(params.token)) return new Response(null, { status: 404 });
  try {
    const blob = await platform.documents.getTokenDocumentBytes(params.token);
    return serveStoredBlob(request, blob);
  } catch {
    return new Response(null, { status: 404 });
  }
}
