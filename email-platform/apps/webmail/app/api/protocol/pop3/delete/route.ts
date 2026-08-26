import { metrics } from '@email-platform/observability';
import { deleteMaildropMessages } from '@app/lib/protocol-maildrop';
import { authorizeProtocolRequest } from '@app/lib/protocol-secret';

export const dynamic = 'force-dynamic';

/**
 * POP3 QUIT commit (UPDATE phase): move the DELE-marked messages to Trash. Trash, never a hard
 * delete — the action stays reversible from webmail, exactly like an in-app trash.
 */
export async function POST(request: Request): Promise<Response> {
  if (!authorizeProtocolRequest(request)) return new Response('unauthorized', { status: 401 });
  let payload: { email?: unknown; ids?: unknown };
  try {
    payload = (await request.json()) as { email?: unknown; ids?: unknown };
  } catch {
    return new Response('bad request', { status: 400 });
  }
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const ids = Array.isArray(payload.ids)
    ? payload.ids.filter((v): v is string => typeof v === 'string')
    : [];
  if (!email) return new Response('missing email', { status: 400 });
  const deleted = await deleteMaildropMessages(email, ids);
  if (deleted > 0) metrics.counter('protocol_pop3_deleted_total').inc(deleted);
  return Response.json({ deleted });
}
