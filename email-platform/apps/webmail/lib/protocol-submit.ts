import { sanitizeEmailHtml } from '@email-platform/ui';
import type { AttachmentMeta } from '@email-platform/mailbox';
import { decodeAttachments, type InboundAttachmentPayload } from '@app/lib/inbound-filing';
import { mailboxFor, platform } from '@app/lib/platform';

/** The submission payload the protocol daemon POSTs (its ParsedSubmission, JSON-shaped). */
export interface ProtocolSubmission {
  authenticatedUser?: string;
  to?: string[];
  cc?: string[];
  bcc?: string[];
  subject?: string;
  html?: string;
  text?: string;
  inReplyTo?: string;
  attachments?: InboundAttachmentPayload[];
}

/** Permanently unacceptable submission — the route answers 4xx and the daemon maps it to SMTP 5xx. */
export class SubmissionInvalidError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413 | 422 = 422,
  ) {
    super(message);
    this.name = 'SubmissionInvalidError';
  }
}

const asList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && !!v.trim()) : [];

/**
 * File a client-app submission through the SAME pipeline webmail's composer uses:
 * sanitize the HTML body, persist attachment bytes into the shared blob store, then
 * `sendComposed` (or `reply` when the client's In-Reply-To matches a stored message — that keeps
 * phone replies in the same webmail thread). sendComposed forces From to the authenticated
 * mailbox, DKIM-signs via the shared outbound, files the Sent copy, and relays — so mail sent from
 * a phone behaves exactly like mail sent from the composer.
 */
export async function fileProtocolSubmission(
  sub: ProtocolSubmission,
): Promise<{ messageId: string }> {
  const owner = sub.authenticatedUser?.trim().toLowerCase();
  if (!owner) throw new SubmissionInvalidError('missing authenticated user', 400);
  const to = asList(sub.to);
  const cc = asList(sub.cc);
  const bcc = asList(sub.bcc);
  if (to.length + cc.length + bcc.length === 0) {
    throw new SubmissionInvalidError('no recipients', 400);
  }

  // The submitting account must still be a provisioned, active user (defense in depth — the
  // daemon authenticated it moments ago, but suspension must take effect immediately).
  const users = await platform.identity.service.listUsers();
  const account = users.find((u) => u.email.toLowerCase() === owner);
  if (!account || account.status !== 'active') {
    throw new SubmissionInvalidError('account is not active', 422);
  }

  // Subject-only messages are valid mail (RFC 5321 imposes no minimum content) — an empty body
  // passes through as an empty string rather than bouncing the client with a permanent 5xx.
  const body = sub.html ? sanitizeEmailHtml(sub.html) : (sub.text ?? '');

  const decoded = decodeAttachments(sub.attachments ?? []);
  if ('error' in decoded) {
    throw decoded.error === 'too-large'
      ? new SubmissionInvalidError('attachments too large', 413)
      : new SubmissionInvalidError('bad attachment encoding', 400);
  }
  const metas: AttachmentMeta[] = [];
  for (const att of decoded.attachments) {
    const { id, size, sha256 } = await platform.blobs.put(att.bytes, {
      contentType: att.contentType,
      filename: att.filename,
    });
    metas.push({
      id,
      blobId: id,
      filename: att.filename,
      contentType: att.contentType,
      size,
      sha256,
      inline: att.inline ?? false,
      ...(att.contentId ? { contentId: att.contentId } : {}),
    });
  }

  const { service, repo } = mailboxFor(account.email);
  const input = {
    to,
    cc,
    bcc,
    subject: (sub.subject ?? '').trim(),
    body,
    ...(metas.length ? { attachments: metas } : {}),
  };
  const inReplyTo = sub.inReplyTo?.trim();
  if (inReplyTo) {
    // No Message-ID index exists; a linear scan over this one mailbox is the established pattern.
    const original = (await repo.messages()).find((m) => m.messageIdHeader === inReplyTo);
    if (original) {
      const stored = await service.reply(original.id, input);
      return { messageId: stored.messageIdHeader };
    }
  }
  const stored = await service.sendComposed(input);
  return { messageId: stored.messageIdHeader };
}
