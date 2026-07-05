import type { AttachmentMeta } from '@email-platform/mailbox';

/** How an attachment is presented in the reading pane; `kind` is derived server-side (no client sniffing). */
export interface MessageAttachmentView {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  kind: 'image' | 'pdf' | 'file';
  /** Serving URL (inline view). */
  url: string;
  /** Force-download URL. */
  downloadUrl: string;
}

export function toAttachmentView(messageId: string, a: AttachmentMeta): MessageAttachmentView {
  const kind: MessageAttachmentView['kind'] =
    a.contentType.startsWith('image/') && a.contentType !== 'image/svg+xml'
      ? 'image'
      : a.contentType === 'application/pdf'
        ? 'pdf'
        : 'file';
  const url = `/api/attachments/${encodeURIComponent(messageId)}/${encodeURIComponent(a.id)}`;
  return {
    id: a.id,
    filename: a.filename,
    contentType: a.contentType,
    size: a.size,
    kind,
    url,
    downloadUrl: `${url}?download=1`,
  };
}

/** Normalize a Content-ID for matching: trim, drop surrounding angle brackets, lower-case. */
function normalizeContentId(raw: string): string {
  return raw.trim().replace(/^<|>$/g, '').toLowerCase();
}

/** Content-IDs actually referenced by a `cid:` image src in the body (normalized). */
export function referencedContentIds(body: string): Set<string> {
  const set = new Set<string>();
  if (!body) return set;
  for (const m of body.matchAll(/src\s*=\s*(["'])cid:([^"']+)\1/gi)) {
    set.add(normalizeContentId(String(m[2])));
  }
  return set;
}

/**
 * The attachments to surface in the reading pane's attachment tray — i.e. REAL attachments only.
 * Inline images that the body renders (their Content-ID is referenced by a `cid:` src, e.g. a
 * signature logo or an embedded screenshot) are NOT attachments to the reader, so they are excluded
 * here — otherwise they'd appear twice (inline AND as a paperclip attachment). Anything named in
 * `excludeIds` (e.g. calendar `.ics` parts already shown as invite cards) is dropped too.
 */
export function visibleAttachmentViews(
  messageId: string,
  body: string,
  attachments: readonly AttachmentMeta[] | undefined,
  excludeIds?: ReadonlySet<string>,
): MessageAttachmentView[] {
  const list = attachments ?? [];
  if (list.length === 0) return [];
  const referenced = referencedContentIds(body);
  return list
    .filter((a) => !excludeIds?.has(a.id))
    .filter((a) => !(a.contentId && referenced.has(normalizeContentId(a.contentId))))
    .map((a) => toAttachmentView(messageId, a));
}

/**
 * Rewrite `cid:<content-id>` image references in a received HTML body to the attachment-serving URL
 * (`/api/attachments/<messageId>/<attachmentId>`) for the matching inline attachment. Inline images
 * in real mail reference attachments by Content-ID; without this rewrite the browser cannot resolve
 * `cid:` and the image renders broken.
 *
 * Resilient by design: attachments without a `contentId` (e.g. the current in-memory pipeline may not
 * capture it) simply leave their `cid:` untouched — the sanitizer keeps the reference and any
 * https/data:image inline images still render. This is a pure string transform (server-side, before
 * sanitisation) so it is deterministic and testable.
 */
export function rewriteCidReferences(
  body: string,
  messageId: string,
  attachments: readonly AttachmentMeta[] | undefined,
): string {
  if (!body || !attachments || attachments.length === 0) return body;
  const byCid = new Map<string, AttachmentMeta>();
  for (const a of attachments) {
    if (a.contentId) byCid.set(normalizeContentId(a.contentId), a);
  }
  if (byCid.size === 0) return body;

  // Match cid: references inside quoted src attributes (single or double quotes).
  return body.replace(/(src\s*=\s*)(["'])cid:([^"']+)\2/gi, (whole, prefix, quote, ref) => {
    const match = byCid.get(normalizeContentId(String(ref)));
    if (!match) return whole;
    const url = `/api/attachments/${encodeURIComponent(messageId)}/${encodeURIComponent(match.id)}`;
    return `${prefix}${quote}${url}${quote}`;
  });
}
