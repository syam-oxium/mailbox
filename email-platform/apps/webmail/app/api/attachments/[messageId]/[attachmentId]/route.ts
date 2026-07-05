import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const ATTACHMENT_ID = /^att_[A-Za-z0-9_-]+$/;

// Types that are safe to render inline. The served Content-Type is derived here, never echoed from
// the stored (attacker-influenceable) value for risky types.
const INLINE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
]);

/** Bytes that could execute in a document context — always forced to download as octet-stream. */
const DANGEROUS_INLINE = new Set([
  'image/svg+xml',
  'text/html',
  'application/xhtml+xml',
  'text/xml',
  'application/xml',
]);

const RESPONSE_CSP =
  "default-src 'none'; img-src 'self'; object-src 'none'; script-src 'none'; style-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox";

function decideServing(
  rawContentType: string,
  forceDownload: boolean,
  isDocumentNav: boolean,
): { type: string; disposition: 'inline' | 'attachment' } {
  // Normalize: lowercase + drop parameters so "IMAGE/SVG+XML" or "image/svg+xml; charset=..." can't
  // slip past the dangerous-type allowlist.
  const contentType = rawContentType.split(';')[0]!.trim().toLowerCase();
  if (DANGEROUS_INLINE.has(contentType)) {
    return { type: 'application/octet-stream', disposition: 'attachment' };
  }
  // A PDF opened as a TOP-LEVEL document can execute embedded JS in the browser's PDF viewer — force
  // download for top-level navigations, while still allowing the sandboxed <object> preview inline.
  const pdfTopLevel = contentType === 'application/pdf' && isDocumentNav;
  if (!forceDownload && !pdfTopLevel && INLINE_TYPES.has(contentType)) {
    return { type: contentType, disposition: 'inline' };
  }
  const type = INLINE_TYPES.has(contentType) ? contentType : 'application/octet-stream';
  return { type, disposition: 'attachment' };
}

/** RFC 5987 Content-Disposition filename (CR/LF/quote stripped, non-ASCII percent-encoded). */
function contentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const clean = filename.replace(/[\r\n"\\]/g, '_');
  const ascii = clean.replace(/[^\x20-\x7e]/g, '_');
  const encoded = encodeURIComponent(clean);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

const notFound = () => new Response(null, { status: 404 });

export async function GET(
  request: Request,
  props: { params: Promise<{ messageId: string; attachmentId: string }> },
): Promise<Response> {
  const params = await props.params;
  await ensureSeeded();

  const actor = getActor();
  if (!actor) return new Response(null, { status: 401 });

  const { messageId, attachmentId } = params;
  if (!ATTACHMENT_ID.test(attachmentId)) return notFound();

  const message = await platform.repo.getMessage(messageId);
  if (!message) return notFound();

  // Authz: single-owner mailbox — an authenticated actor may read its own mailbox's attachments.
  // A multi-tenant deployment would additionally verify the message belongs to actor.userId here.
  const meta = message.attachments?.find((a) => a.id === attachmentId);
  if (!meta) return notFound();

  if (meta.size > MAX_ATTACHMENT_BYTES) return new Response(null, { status: 413 });

  const blob = await platform.blobs.get(meta.blobId);
  if (!blob) return notFound();

  const forceDownload = new URL(request.url).searchParams.get('download') === '1';
  const isDocumentNav = request.headers.get('Sec-Fetch-Dest') === 'document';
  const { type, disposition } = decideServing(meta.contentType, forceDownload, isDocumentNav);

  // Copy into a plain ArrayBuffer-backed view so it satisfies BodyInit (the store's Uint8Array is
  // typed over ArrayBufferLike, which the DOM Response type rejects).
  const body = new Uint8Array(blob.bytes);
  return new Response(body, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': contentDisposition(disposition, meta.filename),
      'Content-Length': String(body.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': RESPONSE_CSP,
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'private, no-store',
    },
  });
}
