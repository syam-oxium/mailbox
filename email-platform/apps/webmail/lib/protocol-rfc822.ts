import { createHash } from 'node:crypto';
import MailComposer from 'nodemailer/lib/mail-composer';
import type Mail from 'nodemailer/lib/mailer';
import type { AttachmentBlobStore, StoredMessage } from '@email-platform/mailbox';

/**
 * RFC 822 synthesis for POP3 retrieval. The platform never retains wire bytes (the inbound daemon
 * parses and discards them), so the protocol daemon's RETR is served by rebuilding a MIME message
 * from the stored fields + the attachment blob store.
 *
 * The build is DETERMINISTIC — same stored message, same bytes, across processes and restarts:
 * boundaries derive from the message id (`baseBoundary`), and Date/Message-ID come from stored
 * fields. That is what lets POP3 STAT/LIST sizes (computed here at list time) stay byte-exact for
 * a later RETR even if the raw cache was evicted in between.
 */

const HTML_TAG = /<[a-z][\s\S]*>/i;

/** Same stripping the outbound relay applies to build a text alternative for an HTML body. */
function toText(body: string): string {
  return body
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const wrapId = (id: string): string => (/^<.*>$/.test(id) ? id : `<${id}>`);

export async function synthesizeRfc822(
  msg: StoredMessage,
  blobs: AttachmentBlobStore,
): Promise<Buffer> {
  const attachments: Mail.Attachment[] = [];
  for (const meta of msg.attachments ?? []) {
    const blob = await blobs.get(meta.blobId);
    // A missing blob (evicted/never stored) must not make the whole message unreadable.
    if (!blob) continue;
    attachments.push({
      filename: meta.filename,
      content: Buffer.from(blob.bytes),
      contentType: meta.contentType,
      ...(meta.contentId ? { cid: meta.contentId } : {}),
      ...(meta.inline ? { contentDisposition: 'inline' as const } : {}),
    });
  }

  const isHtml = HTML_TAG.test(msg.body);
  const references = (msg.references ?? []).filter(Boolean);
  const inReplyTo = references[references.length - 1];
  const mail: Mail.Options & { baseBoundary?: string } = {
    from: msg.from,
    to: msg.to.join(', '),
    subject: msg.subject,
    date: new Date(msg.receivedAt),
    messageId: wrapId(msg.messageIdHeader),
    ...(references.length ? { references: references.map(wrapId) } : {}),
    ...(inReplyTo ? { inReplyTo: wrapId(inReplyTo) } : {}),
    ...(isHtml ? { html: msg.body, text: toText(msg.body) } : { text: msg.body }),
    ...(attachments.length ? { attachments } : {}),
    baseBoundary: createHash('sha256').update(msg.id).digest('hex').slice(0, 24),
  };
  return new MailComposer(mail).compile().build();
}
