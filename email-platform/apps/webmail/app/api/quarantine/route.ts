import { platform } from '@app/lib/platform';
import {
  fileInboundMessage,
  decodeAttachments,
  type InboundPayload,
} from '@app/lib/inbound-filing';
import { isDomainError } from '@app/lib/domain-error';

export const dynamic = 'force-dynamic';

/**
 * Internal quarantine review API — the admin console's surface onto the webmail-owned durable
 * quarantine (webmail is the sole writer of the store AND of mailboxes, so release can genuinely
 * re-deliver). Authenticated by the same shared secret as /api/inbound (one internal-network trust
 * channel). Reviewer AUTHORIZATION is enforced here by the service's roster — the live directory's
 * active admins — not by the caller.
 *
 *  GET  → list entries (Dates as ISO strings; contentRef stays server-side)
 *  POST → { action: 'release' | 'deny', id, reviewer, note? }
 *         release re-files the retained envelope through the same path live delivery uses.
 */

function unauthorized(request: Request): Response | null {
  const secret = process.env.INBOUND_SECRET;
  if (!secret || request.headers.get('x-inbound-secret') !== secret) {
    return new Response('unauthorized', { status: 401 });
  }
  return null;
}

function statusFor(error: unknown): number {
  if (!isDomainError(error)) return 500;
  if (error.code === 'PERMISSION_DENIED') return 403;
  if (error.code === 'NOT_FOUND') return 404;
  return 409; // VALIDATION / CONFLICT — e.g. releasing an already-reviewed entry
}

export async function GET(request: Request): Promise<Response> {
  const denied = unauthorized(request);
  if (denied) return denied;
  const entries = (await platform.quarantine.service.listQuarantine()).map((e) => ({
    id: e.id,
    messageId: e.messageId,
    reason: e.reason,
    state: e.state,
    quarantinedAt: e.quarantinedAt.toISOString(),
    ...(e.reviewedBy ? { reviewedBy: e.reviewedBy } : {}),
    ...(e.reviewedAt ? { reviewedAt: e.reviewedAt.toISOString() } : {}),
    ...(e.reviewNote ? { reviewNote: e.reviewNote } : {}),
    ...(e.from ? { from: e.from } : {}),
    ...(e.to ? { to: e.to } : {}),
    ...(e.subject !== undefined ? { subject: e.subject } : {}),
    hasContent: Boolean(e.contentRef),
  }));
  return Response.json({ entries });
}

interface ReviewBody {
  action?: string;
  id?: string;
  reviewer?: string;
  note?: string;
}

export async function POST(request: Request): Promise<Response> {
  const denied = unauthorized(request);
  if (denied) return denied;

  let body: ReviewBody;
  try {
    body = (await request.json()) as ReviewBody;
  } catch {
    return new Response('bad request', { status: 400 });
  }
  const { action, id, reviewer } = body;
  if ((action !== 'release' && action !== 'deny') || !id?.trim() || !reviewer?.trim()) {
    return new Response('action, id and reviewer are required', { status: 400 });
  }

  try {
    if (action === 'deny') {
      await platform.quarantine.service.denyQuarantine(id, reviewer, body.note);
      return Response.json({ ok: true, delivered: 0, dropped: [] });
    }

    // Snapshot the entry BEFORE the state transition so a failed re-delivery can revert it —
    // otherwise the mail would be marked released while never reaching a mailbox, with no retry.
    const before = await platform.quarantine.service.listQuarantine();
    const original = before.find((e) => e.id === id);
    const released = await platform.quarantine.service.releaseQuarantine(id, reviewer, body.note);

    if (!released.contentRef) {
      // Legacy metadata-only entry (pre-retention): the state transition is all a release can do.
      return Response.json({ ok: true, delivered: 0, dropped: [], retained: false });
    }
    try {
      const blob = await platform.quarantine.blobs.get(released.contentRef);
      if (!blob) throw new Error(`retained content ${released.contentRef} is missing`);
      const envelope = JSON.parse(new TextDecoder().decode(blob.bytes)) as InboundPayload;
      const decoded = decodeAttachments(envelope.attachments ?? []);
      if ('error' in decoded) throw new Error(`retained content invalid: ${decoded.error}`);
      const { delivered, dropped } = await fileInboundMessage(envelope, decoded.attachments);
      return Response.json({ ok: true, delivered, dropped, retained: true });
    } catch (redeliveryError) {
      // Revert to pending so the reviewer can retry once the cause is fixed — a released-but-
      // undelivered entry would otherwise be permanently stuck (release requires pending state).
      if (original) await platform.quarantine.store.putQuarantine(original);
      const message =
        redeliveryError instanceof Error ? redeliveryError.message : 'redelivery failed';
      return Response.json(
        { ok: false, error: message, reverted: Boolean(original) },
        {
          status: 502,
        },
      );
    }
  } catch (error) {
    const status = statusFor(error);
    const message = error instanceof Error ? error.message : 'review failed';
    return new Response(message, { status });
  }
}
