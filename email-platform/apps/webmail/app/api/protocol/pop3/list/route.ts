import { listMaildrop } from '@app/lib/protocol-maildrop';
import { authorizeProtocolRequest } from '@app/lib/protocol-secret';

export const dynamic = 'force-dynamic';

/** POP3 maildrop listing for the protocol daemon: `{ messages: [{ id, sizeBytes }] }`. */
export async function POST(request: Request): Promise<Response> {
  if (!authorizeProtocolRequest(request)) return new Response('unauthorized', { status: 401 });
  let payload: { email?: unknown };
  try {
    payload = (await request.json()) as { email?: unknown };
  } catch {
    return new Response('bad request', { status: 400 });
  }
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!email) return new Response('missing email', { status: 400 });
  return Response.json({ messages: await listMaildrop(email) });
}
