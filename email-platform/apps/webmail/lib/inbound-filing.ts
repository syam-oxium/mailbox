import { metrics, rootLogger } from '@email-platform/observability';
import { platform, mailboxFor } from '@app/lib/platform';
import { displayName, threadHref } from '@app/lib/ui-helpers';

/**
 * Shared inbound-mail filing: decode + validate the daemon's JSON envelope and file it into every
 * provisioned, ACTIVE recipient's mailbox. Used by BOTH delivery surfaces so they cannot drift:
 *  - POST /api/inbound (live delivery from the MX daemon)
 *  - POST /api/quarantine release (re-delivery of retained, reviewer-released mail)
 */

/** Fail-safe cap on total decoded inbound attachment bytes per message (SYS-NFR-003). */
export const MAX_INBOUND_ATTACHMENT_BYTES = 30 * 1024 * 1024;

export interface InboundAttachmentPayload {
  filename?: string;
  contentType?: string;
  contentBase64?: string;
  sizeBytes?: number;
  sha256?: string;
  inline?: boolean;
  contentId?: string;
}

export interface InboundPayload {
  from?: string;
  to?: string[];
  subject?: string;
  body?: string;
  messageIdHeader?: string;
  references?: string[];
  attachments?: InboundAttachmentPayload[];
}

export interface DecodedAttachment {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
  inline?: boolean;
  contentId?: string;
}

/**
 * Decode the base64 attachment bytes the inbound daemon POSTs into the raw-byte shape the mailbox
 * `receive()` expects. Returns an `error` when any attachment is malformed or the total decoded size
 * exceeds the cap — callers reject with 413/400 rather than filing a truncated/garbage attachment.
 */
export function decodeAttachments(
  raw: InboundAttachmentPayload[],
): { attachments: DecodedAttachment[] } | { error: 'bad-base64' | 'too-large' } {
  const attachments: DecodedAttachment[] = [];
  let total = 0;
  for (const a of raw) {
    if (typeof a.contentBase64 !== 'string') return { error: 'bad-base64' };
    const buf = Buffer.from(a.contentBase64, 'base64');
    // Reject payloads whose base64 doesn't round-trip (Buffer silently drops invalid chars otherwise).
    if (buf.toString('base64').replace(/=+$/, '') !== a.contentBase64.replace(/=+$/, '')) {
      return { error: 'bad-base64' };
    }
    total += buf.byteLength;
    if (total > MAX_INBOUND_ATTACHMENT_BYTES) return { error: 'too-large' };
    attachments.push({
      filename: a.filename?.trim() || 'attachment',
      contentType: a.contentType || 'application/octet-stream',
      bytes: Uint8Array.from(buf),
      inline: a.inline ?? false,
      ...(a.contentId ? { contentId: a.contentId } : {}),
    });
  }
  return { attachments };
}

/**
 * File a validated inbound envelope into each active recipient's mailbox. Mail is filed only for
 * provisioned, active accounts — unknown addresses are dropped (never auto-created) and the drop is
 * counted + logged: we already answered 250 on the wire, so a drop here is silent mail destruction
 * unless it leaves a trace.
 */
export async function fileInboundMessage(
  payload: InboundPayload,
  attachments: DecodedAttachment[],
): Promise<{ delivered: number; dropped: string[] }> {
  const recipients = (payload.to ?? []).map((r) => r.trim()).filter(Boolean);
  const users = await platform.identity.service.listUsers();
  const active = new Set(
    users.filter((u) => u.status === 'active').map((u) => u.email.toLowerCase()),
  );

  let delivered = 0;
  const dropped: string[] = [];
  for (const rcpt of recipients) {
    if (!active.has(rcpt.toLowerCase())) {
      dropped.push(rcpt);
      continue;
    }
    const stored = await mailboxFor(rcpt).service.receive({
      from: payload.from ?? '',
      to: [rcpt],
      subject: payload.subject ?? '',
      body: payload.body ?? '',
      messageIdHeader: payload.messageIdHeader ?? `inbound-${Date.now()}@threadmail`,
      ...(Array.isArray(payload.references) && payload.references.length
        ? { references: payload.references.filter((r) => typeof r === 'string' && r.trim()) }
        : {}),
      ...(attachments.length ? { attachments } : {}),
    });
    delivered += 1;

    // Browser notification for the recipient (CAP-NTF). Addressed to this recipient only, and
    // deep-linked to the thread the mail landed in so a click opens the actual conversation.
    // Best-effort: a notification must never fail a delivery that already succeeded.
    try {
      platform.notifications.publish({
        kind: 'mail.received',
        recipients: [rcpt],
        title: displayName(payload.from ?? 'New message'),
        body: payload.subject?.trim() || '(no subject)',
        href: threadHref(stored.threadId),
        // Collapse per THREAD: a burst on one conversation updates a single notification.
        tag: `mail:${stored.threadId}`,
      });
    } catch {
      // Never let notification fan-out break mail delivery.
    }
  }

  metrics.counter('inbound_delivered_total').inc(delivered);
  metrics.counter('inbound_dropped_total').inc(dropped.length);
  if (dropped.length > 0) {
    rootLogger.warn('inbound recipients dropped: no active mailbox', {
      dropped,
      from: payload.from ?? '',
      subject: payload.subject ?? '',
      messageIdHeader: payload.messageIdHeader ?? '',
    });
  }
  return { delivered, dropped };
}
