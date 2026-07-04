'use server';

import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { canSee } from '@email-platform/chat';
import { buildClaims, signTicket } from '@email-platform/huddle';

/**
 * Huddle server actions (huddle plan §2.1 / §5.3) — the auth seam between the cookie-holding webmail
 * app and the stateless SFU. `mintHuddleTicket` gates on the SAME `getActor()` + `canSee` invariant as
 * every chat action, then signs a short-lived HMAC ticket with the shared `HUDDLE_TICKET_SECRET` using
 * the EXACT helpers the gateway verifies with (`@email-platform/huddle` `buildClaims` + `signTicket`),
 * so what webmail signs is byte-for-byte what the gateway checks. `getActiveHuddle` is a read for the
 * header/sidebar badge on load. No `RTCPeerConnection`/media here — the client hook (§5.4) owns that.
 */

/** Ticket TTL — ~120s per §2.1: long enough to open the WS + join, short enough to limit replay. */
const TICKET_TTL_MS = 120_000;

/** Default STUN/WS wiring for M0 (STUN-only ICE; WS rides 443 via Caddy at `/huddle/ws`, §5.7). */
const DEFAULT_STUN_HOST = 'localhost';
const DEFAULT_WS_URL = '/huddle/ws';

/** A single ICE server entry (`{ urls: '…' }`) as consumed by `RTCPeerConnection({ iceServers })`. */
export interface IceServer {
  urls: string;
}

/** What the client needs to open the huddle WS and start a P2P `RTCPeerConnection` (M0: STUN only). */
export interface HuddleTicket {
  token: string;
  wsUrl: string;
  iceServers: IceServer[];
}

/** The badge payload for the header/sidebar: whether a huddle is live here + its active-participant count. */
export interface ActiveHuddleView {
  huddleId: string;
  participantCount: number;
}

/**
 * The shared ticket-signing secret. Read at call time (never at module load) so a missing secret fails
 * the request rather than the build, and fails LOUDLY — an unsigned ticket must never reach the gateway.
 */
function ticketSecret(): string {
  const secret = process.env.HUDDLE_TICKET_SECRET?.trim();
  if (!secret) throw new Error('HUDDLE_TICKET_SECRET is not configured');
  return secret;
}

/** M0 ICE config: a single STUN server derived from `HUDDLE_STUN_HOST` (TURN is added in M1, §5.7). */
function iceServers(): IceServer[] {
  const host = process.env.HUDDLE_STUN_HOST?.trim() || DEFAULT_STUN_HOST;
  return [{ urls: `stun:${host}:3478` }];
}

/** The gateway WebSocket URL the client opens with `?token=<ticket>` (Caddy `/huddle/ws` by default). */
function wsUrl(): string {
  return process.env.HUDDLE_WS_URL?.trim() || DEFAULT_WS_URL;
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
    const claims = buildClaims(actor.email, conversationId, Date.now(), TICKET_TTL_MS);
    const token = signTicket(claims, ticketSecret());
    return { ok: true, ticket: { token, wsUrl: wsUrl(), iceServers: iceServers() } };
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
