import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { normalizeEmail } from '@app/lib/email';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Serve an editor-uploaded image blob by its opaque id. These blobs are not tied to a message, so we
 * serve by id alone — but ONLY the signed-in actor's OWN editor images: the blob must carry an `owner`
 * that matches the actor (bound at upload time). This closes a BOLA / confused-deputy hole — the blob
 * store is shared by mail, calendar, chat and editor images, so serving any blob by raw id would let
 * one user read another's (or a mail/chat) blob given only its opaque key. We also require the STORED
 * content-type to be a safe raster image; anything else 404s rather than being echoed (the stored type
 * is treated as untrusted). nosniff + a locked-down CSP block content sniffing / script execution.
 */

const IMAGE_ID = /^[A-Za-z0-9_-]+$/;

/** Raster image types safe to serve inline. Never SVG (it can execute script). */
const INLINE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

const RESPONSE_CSP =
  "default-src 'none'; img-src 'self'; object-src 'none'; script-src 'none'; style-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox";

const notFound = () => new Response(null, { status: 404 });

export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
): Promise<Response> {
  await ensureSeeded();

  const actor = getActor();
  if (!actor) return new Response(null, { status: 401 });

  const { id } = params;
  if (!IMAGE_ID.test(id)) return notFound();

  const blob = await platform.blobs.get(id);
  if (!blob) return notFound();

  // BOLA guard: serve ONLY the actor's own editor images. A blob with no owner (legacy editor image,
  // or a mail/calendar/chat blob that never sets one) or a different owner is indistinguishable from
  // "not found" here — it is never leaked across users or subsystems. Legacy owner-less editor images
  // therefore 404 until re-uploaded (accepted tradeoff; see PR).
  if (!blob.owner || blob.owner !== normalizeEmail(actor.email)) return notFound();

  // Force image/* only: normalize the stored type and reject anything not on the raster allowlist.
  const contentType = (blob.contentType || '').split(';')[0]!.trim().toLowerCase();
  if (!INLINE_IMAGE_TYPES.has(contentType)) return notFound();

  // Copy into a plain ArrayBuffer-backed view so it satisfies BodyInit.
  const body = new Uint8Array(blob.bytes);
  return new Response(body, {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': 'inline',
      'Content-Length': String(body.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': RESPONSE_CSP,
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'private, no-store',
    },
  });
}
