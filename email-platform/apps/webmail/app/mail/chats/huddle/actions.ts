'use server';

import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { canSee } from '@email-platform/chat';
import { buildClaims, signTicket } from '@email-platform/huddle';
import { sanitizeEmailHtml } from '@email-platform/ui';
import { buildRingMessageHtml } from './ring';
import { announceHuddleInvite } from '@app/lib/huddle-notifications';
import { TICKET_TTL_MS, iceServers, ticketSecret, wsUrl, type HuddleTicket } from './ticket-env';

/**
 * Huddle server actions (huddle plan §2.1 / §5.3) — the auth seam between the cookie-holding webmail
 * app and the stateless SFU. `mintHuddleTicket` gates on the SAME `getActor()` + `canSee` invariant as
 * every chat action, then signs a short-lived HMAC ticket with the shared `HUDDLE_TICKET_SECRET` using
 * the EXACT helpers the gateway verifies with (`@email-platform/huddle` `buildClaims` + `signTicket`),
 * so what webmail signs is byte-for-byte what the gateway checks. `getActiveHuddle` is a read for the
 * header/sidebar badge on load. No `RTCPeerConnection`/media here — the client hook (§5.4) owns that.
 * The env/ICE/ticket plumbing lives in `./ticket-env.ts`, shared with the standalone-meeting surfaces.
 */

export type { HuddleTicket, IceServer } from './ticket-env';

/** The badge payload for the header/sidebar: whether a huddle is live here + its active-participant count. */
export interface ActiveHuddleView {
  huddleId: string;
  participantCount: number;
}

/**
 * Mint a short-lived signed huddle ticket for the signed-in user in `conversationId` (huddle plan
 * §2.1). Gated exactly like a chat action: `getActor()` must be present AND `canSee(conversation, me)`
 * must hold — a caller who is not a member (or the conversation does not exist) gets `ok:false` and NO
 * token, never any leaked huddle state. The claims are built with the shared pure `buildClaims` and
 * signed with `signTicket` under `HUDDLE_TICKET_SECRET`, so the gateway's `verifyTicket` accepts it.
 * The `userEmail` in the ticket is ALWAYS the server-resolved actor — never a client-supplied value.
 */
export async function mintHuddleTicket(
  conversationId: string,
): Promise<{ ok: boolean; ticket?: HuddleTicket; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const conversation = await platform.chat.getConversation(conversationId);
    if (!conversation || !canSee(conversation, actor.email)) {
      return { ok: false, message: 'You cannot join this huddle.' };
    }
    const now = Date.now();
    const claims = buildClaims(actor.email, conversationId, now, TICKET_TTL_MS);
    const token = signTicket(claims, ticketSecret());
    return {
      ok: true,
      ticket: {
        token,
        wsUrl: wsUrl(),
        iceServers: iceServers(actor.email, now),
        kind: conversation.kind,
      },
    };
  } catch {
    // Never surface the secret-config error text to the client — a generic failure is enough.
    return { ok: false, message: 'Could not start the huddle.' };
  }
}

/**
 * Read the live huddle in `conversationId`, if any, for the header/sidebar badge on load (huddle plan
 * §5.3). Gated by `getActor()` + `canSee` so a non-member never learns whether a huddle is live in a
 * conversation they cannot see. Returns `null` (via `ok:true`) when there is no active huddle.
 */
export async function getActiveHuddle(
  conversationId: string,
): Promise<{ ok: boolean; huddle?: ActiveHuddleView | null; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  try {
    const conversation = await platform.chat.getConversation(conversationId);
    if (!conversation || !canSee(conversation, actor.email)) {
      return { ok: false, message: 'You cannot view this conversation.' };
    }
    const huddle = await platform.huddle.activeForConversation(conversationId);
    if (!huddle) return { ok: true, huddle: null };
    const participantCount = huddle.participants.filter((p) => p.leftAt == null).length;
    return { ok: true, huddle: { huddleId: huddle.id, participantCount } };
  } catch {
    return { ok: false, message: 'Could not read huddle state.' };
  }
}

/**
 * Ring an org member into a CHANNEL huddle (Stage 2). Delivers the ring as a normal chat message in
 * the ringer↔target DM (created on demand): it rides the existing SSE + desktop-notification pipeline,
 * survives reload, and carries an auto-join "Join huddle" link (`?huddle=1`). Gates: the actor must
 * `canSee` the huddle's conversation, and so must the TARGET (never leak a private channel's huddle to
 * a non-member — and a non-member couldn't mint a join ticket anyway). DM huddles are P2P and cap at
 * two peers, so ringing is channel-only.
 */
export async function ringToHuddle(
  conversationId: string,
  targetEmail: string,
): Promise<{ ok: boolean; message?: string }> {
  const actor = getActor();
  if (!actor) return { ok: false, message: 'Please sign in.' };
  const target = targetEmail.trim().toLowerCase();
  if (!target) return { ok: false, message: 'Pick someone to ring.' };
  if (target === actor.email.toLowerCase()) {
    return { ok: false, message: 'You are already in the huddle.' };
  }
  try {
    const conversation = await platform.chat.getConversation(conversationId);
    if (!conversation || !canSee(conversation, actor.email)) {
      return { ok: false, message: 'You cannot invite people to this huddle.' };
    }
    if (conversation.kind !== 'channel') {
      return { ok: false, message: 'Ringing is only available for channel huddles.' };
    }
    if (!canSee(conversation, target)) {
      return { ok: false, message: 'They are not a member of this channel.' };
    }
    const dm = await platform.chat.ensureDm(actor.email, target);
    const html = sanitizeEmailHtml(
      buildRingMessageHtml(actor.email, conversation.name ?? 'channel', conversationId),
    );
    await platform.chat.sendMessage(dm.id, actor.email, html, { format: 'html' });
    // Desktop notification for the person being rung (CAP-NTF), on top of the DM itself: a ring is
    // a live call, so it must reach them even if they are on another screen in the app.
    void announceHuddleInvite(conversationId, actor.email, target).catch(() => undefined);
    return { ok: true };
  } catch (error: unknown) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not ring them.',
    };
  }
}
