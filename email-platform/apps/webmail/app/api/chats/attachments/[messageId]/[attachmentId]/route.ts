import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Chat attachment serve route (§ chat-attachments-whatsapp-plan A4). Structurally identical to the mail
 * serve route — same `decideServing` derivation, RFC 5987 disposition, hardened headers, and
 * 404-on-every-miss (never 403). The ONLY difference is the authorization core: instead of mail's
 * single-owner mailbox read, it resolves the message via `getMessageForViewer` (canSee-gated) and reads
 * the blob key ONLY from that stored message — so a viewer can never name a blob outside a conversation
 * they can see, and the raw `storageKey` never appears in a URL.
 */

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const ATTACHMENT_ID = /^att_[A-Za-z0-9_-]+$/;

// Types safe to render inline. Audio is added vs the mail route (it is not script-executable); the
// served Content-Type is derived here, never echoed from the stored value for risky types.
const INLINE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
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
  "default-src 'none'; img-src 'self'; media-src 'self'; object-src 'none'; script-src 'none'; style-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox";

function decideServing(
  rawContentType: string,
  forceDownload: boolean,
  isDocumentNav: boolean,
): { type: string; disposition: 'inline' | 'attachment' } {
  const contentType = rawContentType.split(';')[0]!.trim().toLowerCase();
  if (DANGEROUS_INLINE.has(contentType)) {
    return { type: 'application/octet-stream', disposition: 'attachment' };
  }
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

  // Authz: resolve the message ONLY if the viewer can see its conversation (getMessageForViewer applies
  // canSee). Returns null on missing message OR unauthorized — both surface as an identical 404.
  const message = await platform.chat.getMessageForViewer(messageId, actor.email);
  if (!message) return notFound();

  // A soft-deleted message revokes access to its attachment bytes: the UI already hides them, and this
  // stops anyone who captured the opaque serve URL from continuing to read the blob after deletion.
  if (message.deletedAt) return notFound();

  const meta = message.attachments?.find((a) => a.id === attachmentId);
  if (!meta || !meta.storageKey) return notFound();

  if (meta.size > MAX_ATTACHMENT_BYTES) return new Response(null, { status: 413 });

  // The blob key comes from the SERVER-STORED message the actor is authorized to read — never the
  // request — so this cannot be steered to another subsystem's blob.
  const blob = await platform.blobs.get(meta.storageKey);
  if (!blob) return notFound();

  const forceDownload = new URL(request.url).searchParams.get('download') === '1';
  const isDocumentNav = request.headers.get('Sec-Fetch-Dest') === 'document';
  const { type, disposition } = decideServing(meta.contentType, forceDownload, isDocumentNav);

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
