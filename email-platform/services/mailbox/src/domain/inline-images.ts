/**
 * Inline-image detection + rewrite for outbound MIME (Doc-1 SYS-MBX-002).
 *
 * Signature/body inline images inserted by the editor point at our auth-gated `/api/images/<id>` URL,
 * which external recipients (Zoho/Gmail) cannot fetch — so those images render blank away from our own
 * webmail. When SENDING we embed such images as `cid:` inline attachments so they travel inside the
 * message and render everywhere. This module is PURE (string in, string/refs out): it only classifies
 * `<img src>` values and rewrites a single occurrence to `cid:<contentId>`. Byte fetching / base64
 * decoding lives in the application layer, keeping the domain free of I/O (SYS-ARCH-003).
 */

/** An inline `<img>` reference worth embedding: either a stored blob (`/api/images/<id>`) or a data URI. */
export interface InlineImageRef {
  /** The exact matched `src` attribute value (used to target the rewrite). */
  match: string;
  /** The raw `src` value. */
  src: string;
  /** `blob` → served from our blob store; `data` → an inline `data:` URI. */
  kind: 'blob' | 'data';
  /** The blob id, present when `kind === 'blob'`. */
  blobId?: string;
  /** The whole `data:` URL, present when `kind === 'data'`. */
  dataUrl?: string;
}

/** `<img ... src="X" ...>` — capture the src value under either quote style, robust to attribute order. */
const IMG_SRC = /<img\b[^>]*?\bsrc\s*=\s*("([^"]*)"|'([^']*)')[^>]*>/gi;

/** `/api/images/<id>` optionally prefixed by a scheme + host (an absolute URL our webmail may emit). */
const BLOB_URL = /^(?:[a-z][a-z0-9+.-]*:\/\/[^/]+)?\/api\/images\/([A-Za-z0-9_-]+)\/?$/i;

/** `data:image/<png|jpeg|jpg|gif|webp>;base64,<payload>` — the only data URIs we embed. */
const DATA_URL = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Find inline `<img>` references worth embedding as `cid:` attachments. Only two forms are returned:
 * blob URLs (`/api/images/<id>` or `<scheme>://<host>/api/images/<id>`) and base64 image data URIs.
 * Everything else — `cid:...`, external `http(s)` images, empty/other schemes — is IGNORED and never
 * returned, so already-embedded and remote images pass through untouched.
 */
export function findInlineImageRefs(html: string): InlineImageRef[] {
  const refs: InlineImageRef[] = [];
  for (const m of html.matchAll(IMG_SRC)) {
    const src = (m[2] ?? m[3] ?? '').trim();
    if (!src) continue;

    const blob = BLOB_URL.exec(src);
    if (blob) {
      refs.push({ match: src, src, kind: 'blob', blobId: blob[1]! });
      continue;
    }
    if (DATA_URL.test(src)) {
      refs.push({ match: src, src, kind: 'data', dataUrl: src });
    }
    // cid:, http(s), and any other scheme are intentionally ignored.
  }
  return refs;
}

/**
 * Rewrite the `src` of the `<img>` whose src value equals `originalSrc` to `cid:<contentId>`, preserving
 * the original quote style. Only that image's src is changed; other attributes and other images are left
 * as-is. `contentId` must NOT include angle brackets — the adapter maps it onto the attachment `cid` and
 * nodemailer resolves `cid:<contentId>` in the html against it.
 */
export function rewriteInlineImageSrc(
  html: string,
  originalSrc: string,
  contentId: string,
): string {
  const cid = `cid:${contentId}`;
  return html.replace(IMG_SRC, (whole, _quoted, dq, sq) => {
    const value = (dq ?? sq ?? '').trim();
    if (value !== originalSrc) return whole;
    const quote = dq !== undefined ? '"' : "'";
    // Replace only this img's src attribute value, keeping the same quote character.
    return whole.replace(/(\bsrc\s*=\s*)("[^"]*"|'[^']*')/i, `$1${quote}${cid}${quote}`);
  });
}
