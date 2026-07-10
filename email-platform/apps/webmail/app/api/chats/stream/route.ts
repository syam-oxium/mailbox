import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import {
  canSee,
  presenceEvent,
  normalizeEmail,
  type ChatEventEnvelope,
  type TypingPayload,
  type PresencePayload,
  type ConversationDeletedPayload,
} from '@email-platform/chat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** How often to send a heartbeat comment so proxies/browsers keep the SSE connection open. */
const HEARTBEAT_MS = 25_000;

/**
 * Server-Sent Events stream for live chat. The signed-in user subscribes to the shared in-process
 * realtime hub (platform.chat) and receives a typed ChatEventEnvelope (§3.3). We authorize
 * per-recipient before enqueuing an SSE `data:` line carrying the JSON envelope verbatim; the
 * frontend routes by `envelope.type`. Delivery rules by category:
 *
 *  • Durable events (message.created|updated|deleted, reaction.updated, conversation.updated) —
 *    scoped to a conversation: deliver only when the user `canSee` that conversation (Phase-1 rule,
 *    unchanged).
 *  • `typing` (Phase 3, ephemeral, conversation-scoped) — same `canSee` gate AS THE CONVERSATION,
 *    with one extra rule: never echo a typing signal back to the typer themselves.
 *  • `presence` (Phase 3, ephemeral, workspace-global, no conversationId) — delivered to a recipient
 *    only when they share at least one conversation with the subject. "Share a conversation" =
 *    there exists a conversation the SUBJECT can see that the recipient can ALSO see. This is the
 *    simplest-correct choice: it never leaks a user's online/offline state to someone who has no
 *    conversation in common with them (guessable DM ids stay private), while a user's own presence
 *    always reaches everyone they can actually talk to. A user always receives their own presence.
 *
 * On connect the route also pushes an initial `presence` snapshot: one envelope per currently-online
 * user the recipient shares a conversation with, so a freshly-opened tab paints online dots without
 * waiting for the next heartbeat transition.
 *
 * The subscription and heartbeat are torn down when the request is aborted (tab closed / navigation).
 */
export async function GET(request: Request): Promise<Response> {
  const actor = getActor();
  if (!actor) return new Response('Unauthorized', { status: 401 });
  await ensureSeeded();

  const me = actor.email;
  const meNorm = normalizeEmail(me);
  const encoder = new TextEncoder();

  /**
   * Whether `subject` shares at least one conversation with the signed-in recipient: a conversation
   * the subject can see that the recipient can also see. Used to gate workspace-global presence so a
   * user's online state never reaches someone with no conversation in common. A user always "shares"
   * with themselves.
   */
  const sharesConversationWith = async (subject: string): Promise<boolean> => {
    if (normalizeEmail(subject) === meNorm) return true;
    const mine = await platform.chat.listConversations(me);
    return mine.some((c) => canSee(c, subject));
  };

  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // The consumer has gone away between the abort and our cleanup — safe to ignore.
        }
      };

      // Initial comment flushes headers and tells the client the stream is live.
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

      const deliver = (event: ChatEventEnvelope) => send(`data: ${JSON.stringify(event)}\n\n`);

      unsubscribe = platform.chat.subscribe((event: ChatEventEnvelope) => {
        // Presence is workspace-global (no conversationId): deliver only to recipients who share a
        // conversation with the subject. A user always receives their own presence.
        if (event.type === 'presence') {
          const { userEmail } = event.payload as PresencePayload;
          void sharesConversationWith(userEmail)
            .then((shares) => {
              if (shares) deliver(event);
            })
            .catch(() => {
              // A transient repo read failure must not tear down a healthy stream.
            });
          return;
        }

        // A deleted channel can no longer be looked up to authorize, so the envelope SNAPSHOTS its
        // recipients: deliver to everyone when it was public, else only to its (now former) members.
        if (event.type === 'conversation.deleted') {
          const p = event.payload as ConversationDeletedPayload;
          if (p.wasPublic || p.memberEmails.some((m) => normalizeEmail(m) === meNorm)) {
            deliver(event);
          }
          return;
        }

        // Every other event is conversation-scoped. Visibility is authorized per-recipient: an
        // envelope carries the conversation it is scoped to, and DM ids are guessable, so we only
        // deliver an event whose conversation the signed-in user can see. Look the conversation up
        // from the shared repo. A conversation-less non-presence event is unexpected, so it is
        // dropped rather than leaked.
        const conversationId = event.conversationId;
        if (!conversationId) return;
        void platform.chat
          .getConversation(conversationId)
          .then((conversation) => {
            if (!conversation || !canSee(conversation, me)) return;
            // Typing is additionally never echoed back to the typer themselves.
            if (event.type === 'typing') {
              const { userEmail } = event.payload as TypingPayload;
              if (normalizeEmail(userEmail) === meNorm) return;
            }
            deliver(event);
          })
          .catch(() => {
            // A transient repo read failure must not tear down a healthy stream.
          });
      });

      // Initial presence snapshot: one `presence` envelope per currently-online user the recipient
      // shares a conversation with, so a freshly-opened tab paints online dots immediately. Best
      // effort — a read failure here must not prevent the live subscription above from working.
      void (async () => {
        try {
          for (const email of platform.chat.onlineEmails()) {
            if (await sharesConversationWith(email)) {
              deliver(
                presenceEvent({ id: `snap-${email}`, ts: new Date().toISOString() }, email, true),
              );
            }
          }
        } catch {
          // No snapshot on failure; live heartbeats will still update presence.
        }
      })();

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
