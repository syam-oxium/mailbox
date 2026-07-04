import { platform } from '@app/lib/platform';

export const dynamic = 'force-dynamic';

/** The system sender for huddle lifecycle messages ("🎧 Huddle started" / "Huddle ended …"). */
const SYSTEM_SENDER = 'system';

interface SystemMessagePayload {
  conversationId?: string;
  body?: string;
}

/**
 * Internal huddle→chat bridge endpoint (huddle plan §5.3 / §5.6). The SFU has no session cookie, so
 * its `ChatBridge` adapter posts the huddle's system messages ("🎧 Huddle started" / "Huddle ended …")
 * back into the conversation via this route instead of writing chat storage directly (webmail is the
 * SOLE writer of chat state). Authenticated by the shared `HUDDLE_CHAT_BRIDGE_SECRET` header — never
 * publicly-routable intent — and only ever called from the SFU on the internal network. Verifies the
 * secret with a length-safe constant-time compare, then delegates to `platform.chat.sendMessage` as
 * the `system` sender and returns the new message id (which the SFU stores as `threadRootMessageId`).
 */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.HUDDLE_CHAT_BRIDGE_SECRET?.trim();
  const provided = request.headers.get('x-huddle-bridge-secret');
  if (!secret || !provided || !secretsMatch(provided, secret)) {
    return new Response('unauthorized', { status: 401 });
  }

  let payload: SystemMessagePayload;
  try {
    payload = (await request.json()) as SystemMessagePayload;
  } catch {
    return new Response('bad request', { status: 400 });
  }

  const conversationId = payload.conversationId?.trim();
  const body = payload.body?.trim();
  if (!conversationId || !body) {
    return new Response('missing conversationId/body', { status: 400 });
  }

  try {
    const message = await platform.chat.sendMessage(conversationId, SYSTEM_SENDER, body);
    return Response.json({ id: message.id });
  } catch {
    // The conversation may be gone/archived or the system sender not a member — surface a 4xx without
    // leaking the internal error text.
    return new Response('could not post message', { status: 422 });
  }
}

/**
 * Length-safe constant-time comparison of the provided bridge secret against the configured one, so a
 * mismatched secret can't be probed byte-by-byte via response timing. Different lengths short-circuit
 * to `false` (the lengths themselves are not secret).
 */
function secretsMatch(provided: string, expected: string): boolean {
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) {
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
