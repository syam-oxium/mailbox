import { metrics, rootLogger } from '@email-platform/observability';
import { platform, mailboxFor } from '@app/lib/platform';

export const dynamic = 'force-dynamic';

/** Fail-safe cap on total decoded inbound attachment bytes per message (SYS-NFR-003). */
const MAX_INBOUND_ATTACHMENT_BYTES = 30 * 1024 * 1024;

interface InboundAttachmentPayload {
  filename?: string;
  contentType?: string;
  contentBase64?: string;
  sizeBytes?: number;
  sha256?: string;
  inline?: boolean;
  contentId?: string;
}

interface InboundPayload {
  from?: string;
  to?: string[];
  subject?: string;
  body?: string;
  messageIdHeader?: string;
  references?: string[];
  attachments?: InboundAttachmentPayload[];
}

interface DecodedAttachment {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
  inline?: boolean;
  contentId?: string;
}

/**
 * Decode the base64 attachment bytes the inbound daemon POSTs into the raw-byte shape the mailbox
 * `receive()` expects. Returns an `error` when any attachment is malformed or the total decoded size
 * exceeds the cap — the route rejects with 413/400 rather than filing a truncated/garbage attachment.
 */
function decodeAttachments(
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
 * Internal delivery endpoint for the inbound SMTP daemon (Phase 4). The daemon parses an incoming
 * message on port 25, runs the security pipeline, then POSTs the deliverable envelope here. Webmail is
 * the SOLE writer of mailboxes, so routing delivery through this one process avoids cross-process write
 * races on the mailbox files. Authenticated by a shared secret (INBOUND_SECRET); only ever called from
 * localhost. Mail is filed only for recipients that are provisioned, active accounts — unknown
 * addresses are dropped (we never auto-create mailboxes for arbitrary inbound addresses).
 */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.INBOUND_SECRET;
  if (!secret || request.headers.get('x-inbound-secret') !== secret) {
    return new Response('unauthorized', { status: 401 });
  }

  let payload: InboundPayload;
  try {
    payload = (await request.json()) as InboundPayload;
  } catch {
    return new Response('bad request', { status: 400 });
  }

  const recipients = (payload.to ?? []).map((r) => r.trim()).filter(Boolean);
  if (!payload.from || recipients.length === 0) {
    return new Response('missing from/to', { status: 400 });
  }

  const decoded = decodeAttachments(payload.attachments ?? []);
  if ('error' in decoded) {
    return decoded.error === 'too-large'
      ? new Response('attachments too large', { status: 413 })
      : new Response('bad attachment encoding', { status: 400 });
  }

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
    await mailboxFor(rcpt).service.receive({
      from: payload.from,
      to: [rcpt],
      subject: payload.subject ?? '',
      body: payload.body ?? '',
      messageIdHeader: payload.messageIdHeader ?? `inbound-${Date.now()}@threadmail`,
      ...(Array.isArray(payload.references) && payload.references.length
        ? { references: payload.references.filter((r) => typeof r === 'string' && r.trim()) }
        : {}),
      ...(decoded.attachments.length ? { attachments: decoded.attachments } : {}),
    });
    delivered += 1;
  }

  metrics.counter('inbound_delivered_total').inc(delivered);
  metrics.counter('inbound_dropped_total').inc(dropped.length);
  if (dropped.length > 0) {
    // A drop here is mail destruction (we already answered 250 on the wire — no bounce follows),
    // so it must be traceable: the usual cause is a recipient that isn't a provisioned active
    // user's primary address.
    rootLogger.warn('inbound recipients dropped: no active mailbox', {
      dropped,
      from: payload.from,
      subject: payload.subject ?? '',
      messageIdHeader: payload.messageIdHeader ?? '',
    });
  }
  return Response.json({ delivered, dropped });
}
