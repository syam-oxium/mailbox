import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import type { NotificationEvent } from '@email-platform/notifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Heartbeat cadence — keeps proxies from closing an idle SSE connection. Matches the chat stream. */
const HEARTBEAT_MS = 25_000;

/**
 * Server-Sent Events stream for browser notifications (CAP-NTF).
 *
 * One connection per signed-in tab. Authorization is NOT done here: the route hands the actor's
 * email to `subscribeFor`, and the notifications service re-checks recipiency AND the user's
 * category preferences for every event before the listener ever runs. That keeps the "who may see
 * this" rule in one place — a transport cannot accidentally widen it.
 *
 * Separate from `/api/chats/stream` on purpose: chat's stream carries the full conversation event
 * envelope (messages, typing, presence) and is only mounted on the chats screen, whereas
 * notifications must keep flowing while the user is reading mail, on the calendar, or anywhere else
 * in the app. This stream carries only already-rendered, addressed notifications.
 */
export async function GET(request: Request): Promise<Response> {
  const actor = getActor();
  if (!actor) return new Response('Unauthorized', { status: 401 });
  await ensureSeeded();

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Consumer went away between abort and cleanup — safe to ignore.
        }
      };

      // Initial comment flushes headers so the client's `onopen` fires promptly.
      send(': connected\n\n');

      const cleanup = () => {
        if (heartbeat) clearInterval(heartbeat);
        heartbeat = null;
        if (unsubscribe) unsubscribe();
        unsubscribe = null;
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };

      unsubscribe = platform.notifications.subscribeFor(actor.email, (event: NotificationEvent) => {
        send(`data: ${JSON.stringify(event)}\n\n`);
      });

      heartbeat = setInterval(() => send(': ping\n\n'), HEARTBEAT_MS);
      request.signal.addEventListener('abort', cleanup);
    },
    cancel() {
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null;
      if (unsubscribe) unsubscribe();
      unsubscribe = null;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    },
  });
}
