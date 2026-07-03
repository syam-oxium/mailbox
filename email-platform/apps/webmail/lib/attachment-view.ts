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
