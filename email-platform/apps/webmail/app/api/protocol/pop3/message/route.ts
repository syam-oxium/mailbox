import { fetchMaildropMessage } from '@app/lib/protocol-maildrop';
import { authorizeProtocolRequest } from '@app/lib/protocol-secret';

export const dynamic = 'force-dynamic';

/** POP3 RETR/TOP source: `{ raw: <base64 RFC 822> }`, or `{ raw: null }` when the message is gone. */
export async function POST(request: Request): Promise<Response> {
  if (!authorizeProtocolRequest(request)) return new Response('unauthorized', { status: 401 });
  let payload: { email?: unknown; id?: unknown };
  try {
    payload = (await request.json()) as { email?: unknown; id?: unknown };
  } catch {
    return new Response('bad request', { status: 400 });
  }
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const id = typeof payload.id === 'string' ? payload.id : '';
  if (!email || !id) return new Response('missing email/id', { status: 400 });
  const raw = await fetchMaildropMessage(email, id);
  return Response.json({ raw: raw ? raw.toString('base64') : null });
}
