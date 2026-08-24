import { platform } from '@app/lib/platform';
import { announceHuddleStarted } from '@app/lib/huddle-notifications';

export const dynamic = 'force-dynamic';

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
    // `sendSystemMessage` posts as the trusted internal `system` sender WITHOUT the `canSee`
    // membership gate — `system` is never a conversation member, so a DM or private-channel huddle
    // (which the ticket already authorized for the real user) can post its lifecycle messages too.
    // Previously this used `sendMessage(..., 'system', ...)`, which `canSee` rejected everywhere but
    // public channels, so only public-channel huddles could start.
    const message = await platform.chat.sendSystemMessage(conversationId, body);
    // Browser notification for the conversation's members (CAP-NTF). Best-effort and deliberately
    // NOT awaited: the SFU is waiting on this response to store `threadRootMessageId`, and a
    // notification must never delay — or fail — the lifecycle post that is this route's contract.
    void announceHuddleStarted(conversationId).catch(() => undefined);
    return Response.json({ id: message.id });
  } catch {
    // The conversation may be gone — surface a 4xx without leaking the internal error text.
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
