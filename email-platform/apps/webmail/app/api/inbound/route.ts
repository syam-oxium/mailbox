import { metrics } from '@email-platform/observability';
import { platform } from '@app/lib/platform';
import {
  decodeAttachments,
  fileInboundMessage,
  type InboundPayload,
} from '@app/lib/inbound-filing';

export const dynamic = 'force-dynamic';

/** The daemon's quarantine hand-off: the same envelope plus disposition + pipeline reasons. */
interface QuarantinedInboundPayload extends InboundPayload {
  disposition?: string;
  reasons?: string[];
}

/**
 * Internal delivery endpoint for the inbound SMTP daemon (Phase 4). The daemon parses an incoming
 * message on port 25, runs the security pipeline, then POSTs the envelope here. Webmail is the SOLE
 * writer of mailboxes AND of the durable quarantine store, so both paths route through this one
 * process (no cross-process write races). Authenticated by a shared secret (INBOUND_SECRET); only
 * ever called from the internal network.
 *
 *  - deliver/banner mail → filed into each provisioned, active recipient's mailbox
 *  - `disposition: 'quarantine'` → retained durably (entry + full content blob) for reviewer
 *    release/deny via /api/quarantine; NOT filed into any mailbox now
 */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.INBOUND_SECRET;
  if (!secret || request.headers.get('x-inbound-secret') !== secret) {
    return new Response('unauthorized', { status: 401 });
  }

  let payload: QuarantinedInboundPayload;
  try {
    payload = (await request.json()) as QuarantinedInboundPayload;
  } catch {
    return new Response('bad request', { status: 400 });
  }

  const recipients = (payload.to ?? []).map((r) => r.trim()).filter(Boolean);
  if (!payload.from || recipients.length === 0) {
    return new Response('missing from/to', { status: 400 });
  }

  // Decode (and thereby validate + size-cap) attachments for BOTH paths — a quarantined payload
  // with garbage base64 or an oversized body must be rejected on the wire, not retained.
  const decoded = decodeAttachments(payload.attachments ?? []);
  if ('error' in decoded) {
    return decoded.error === 'too-large'
      ? new Response('attachments too large', { status: 413 })
      : new Response('bad attachment encoding', { status: 400 });
  }

  if (payload.disposition === 'quarantine') {
    // Retain the message VERBATIM (the envelope JSON, attachments still base64) so a reviewer
    // release re-files exactly what arrived through the shared fileInboundMessage path.
    const { disposition: _d, reasons, ...envelope } = payload;
    const reasonList = (reasons ?? []).filter((r) => typeof r === 'string' && r.trim());
    const blob = await platform.quarantine.blobs.put(
      new TextEncoder().encode(JSON.stringify(envelope)),
      { contentType: 'application/json', filename: 'quarantined-message.json' },
    );
    const entry = await platform.quarantine.service.recordQuarantine({
      messageId: payload.messageIdHeader ?? `quarantined-${Date.now()}@threadmail`,
      reason: reasonList.join('; ') || 'held by inbound security',
      from: payload.from,
      to: recipients,
      subject: payload.subject ?? '',
      contentRef: blob.id,
    });
    metrics.counter('inbound_quarantined_total').inc();
    return Response.json({ quarantined: true, id: entry.id, delivered: 0, dropped: [] });
  }

  const { delivered, dropped } = await fileInboundMessage(payload, decoded.attachments);
  return Response.json({ delivered, dropped });
}
