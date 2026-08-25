import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';

export const dynamic = 'force-dynamic';

/**
 * Media proxy for inbound WhatsApp attachments.
 *
 * Meta's CDN URLs expire within minutes AND require the access token on the fetch, so a browser can
 * never load one directly. The stored message keeps only the media id; this route resolves it and
 * streams the bytes back, which also keeps the access token server-side.
 *
 * Session-gated: CRM media is customer conversation content, not public.
 */
export async function GET(
  _request: Request,
  { params }: { params: { mediaId: string } },
): Promise<Response> {
  if (!getActor()) return new Response('unauthorized', { status: 401 });

  const mediaId = decodeURIComponent(params.mediaId);
  if (!mediaId) return new Response('bad request', { status: 400 });

  try {
    const media = await platform.crm.fetchMedia(mediaId);
    return new Response(Buffer.from(media.bytes), {
      headers: {
        'content-type': media.contentType,
        // The bytes behind a media id never change, but they are private — cache per browser only.
        'cache-control': 'private, max-age=3600',
        'content-security-policy': "default-src 'none'; sandbox",
      },
    });
  } catch (error: unknown) {
    console.error(`[crm-media] failed to fetch ${mediaId}`, error);
    return new Response('media unavailable', { status: 502 });
  }
}
