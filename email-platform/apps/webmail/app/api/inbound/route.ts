import { platform, mailboxFor } from '@app/lib/platform';

export const dynamic = 'force-dynamic';

interface InboundPayload {
  from?: string;
  to?: string[];
  subject?: string;
  body?: string;
  messageIdHeader?: string;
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
    });
    delivered += 1;
  }

  return Response.json({ delivered, dropped });
}
