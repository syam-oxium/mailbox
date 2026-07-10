import type { StoredBlob } from '@email-platform/documents';

/**
 * Hardened file-serving for the Documents module — same policy as the mail attachment route:
 * inline only for a safe allowlist, PDFs forced to download on top-level navigation (embedded-JS
 * hazard in browser viewers), everything else `application/octet-stream` + attachment, and a
 * fully-sandboxed response CSP.
 */

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

/**
 * Serving allows headroom over the UPLOAD cap: finalize appends a certificate page per signer
 * (each with up to a 200 KB drawn-signature PNG, max 10 signers), so a near-cap upload's sealed
 * output must still be downloadable.
 */
const MAX_SERVE_BYTES = 30 * 1024 * 1024;

const INLINE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
]);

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

export function serveStoredBlob(request: Request, blob: StoredBlob): Response {
  if (blob.bytes.byteLength > MAX_SERVE_BYTES) return new Response(null, { status: 413 });
  const forceDownload = new URL(request.url).searchParams.get('download') === '1';
  const isDocumentNav = request.headers.get('Sec-Fetch-Dest') === 'document';
  const { type, disposition } = decideServing(blob.contentType, forceDownload, isDocumentNav);
  const body = new Uint8Array(blob.bytes);
  return new Response(body, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': contentDisposition(disposition, blob.filename),
      'Content-Length': String(body.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': RESPONSE_CSP,
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'private, no-store',
    },
  });
}
