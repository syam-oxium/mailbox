'use server';

import { createHmac } from 'node:crypto';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { canSee } from '@email-platform/chat';
import { buildClaims, signTicket, type HuddleKind } from '@email-platform/huddle';
import { sanitizeEmailHtml } from '@email-platform/ui';
import { buildRingMessageHtml } from './ring';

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

/**
 * TURN credential TTL. The coturn ephemeral-credential (REST) scheme encodes the expiry directly in the
 * username (`<unixExpiry>:<email>`); coturn rejects the cred once that timestamp passes. Kept short
 * (10 min) — long enough to outlast the join handshake and re-ICE, short enough that a leaked cred is
 * near-useless. Independent of the ~120s ticket TTL: TURN creds must survive the whole call, the ticket
 * only the WS open.
 */
const TURN_CRED_TTL_MS = 600_000;

/**
 * A single ICE server entry as consumed by `RTCPeerConnection({ iceServers })`. STUN entries carry only
 * `urls`; TURN entries additionally carry the time-limited `username`/`credential` pair (§6). The two
 * cred fields are optional so a plain STUN entry stays `{ urls }`.
 */
export interface IceServer {
  urls: string;
  username?: string;
  credential?: string;
}

/** What the client needs to open the huddle WS and start a P2P `RTCPeerConnection` (M0: STUN only). */
export interface HuddleTicket {
  token: string;
  wsUrl: string;
  iceServers: IceServer[];
  /**
   * The conversation's kind, resolved server-side (huddle plan §6 architecture decision). It selects
   * the client media path: a `dm` huddle keeps the M0/M2 P2P `RTCPeerConnection` UNCHANGED; a `channel`
   * huddle runs through the mediasoup SFU. Sent verbatim in the `join` payload — the gateway trusts the
   * persisted huddle kind over this, so the two never diverge.
   */
  kind: HuddleKind;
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

/**
 * Derive a coturn ephemeral (REST) TURN credential for `userEmail`, valid until `now + TURN_CRED_TTL_MS`
 * (§6). This is the standard coturn `--use-auth-secret` scheme: `username = <unixExpiry>:<userEmail>`
 * and `credential = base64(HMAC-SHA1(TURN_SECRET, username))`. coturn recomputes the same HMAC from its
 * `--static-auth-secret` and accepts the relay if they match and the expiry is in the future — so no
 * static TURN password ever reaches the browser. Note the digest is base64 (NOT base64url) and SHA1, per
 * the coturn spec — deliberately different from the ticket's base64url/SHA256.
 */
function turnCredential(
  secret: string,
  userEmail: string,
  nowMs: number,
): { username: string; credential: string } {
  const expiry = Math.floor((nowMs + TURN_CRED_TTL_MS) / 1000);
  const username = `${expiry}:${userEmail}`;
  const credential = createHmac('sha1', secret).update(username).digest('base64');
  return { username, credential };
}

/**
 * ICE config for the browser. Always includes the STUN server (direct-path discovery). When `TURN_SECRET`
 * is configured (M1), it ALSO appends a TURN relay entry with per-user, time-limited HMAC creds so
 * restrictive-NAT clients get a working media path; the relay host is the same coturn box as STUN. If
 * `TURN_SECRET` is absent (M0-only / dev), the TURN entry is omitted and behaviour is unchanged.
 */
function iceServers(userEmail: string, nowMs: number): IceServer[] {
  const host = process.env.HUDDLE_STUN_HOST?.trim() || DEFAULT_STUN_HOST;
  const servers: IceServer[] = [{ urls: `stun:${host}:3478` }];

  const turnHost = process.env.HUDDLE_TURN_HOST?.trim() || host;
  const turnSecret = process.env.TURN_SECRET?.trim();
  if (turnSecret) {
    const { username, credential } = turnCredential(turnSecret, userEmail, nowMs);
    // TURN over UDP (the fast relay for symmetric-NAT clients) AND over TCP on the SAME 3478 listener.
    // The TCP relay is the fix for "Huddle unavailable" on networks that block UDP outright (common on
    // corporate/campus/mobile Wi-Fi): there, direct media, STUN, and TURN-over-UDP all get dropped, so
    // the browser can only reach the media server by tunnelling the relay over TCP. `iceTransportPolicy`
    // stays 'all' (SFU + P2P), so a UDP-capable network still prefers the fast direct path.
    servers.push({ urls: `turn:${turnHost}:3478?transport=udp`, username, credential });
    servers.push({ urls: `turn:${turnHost}:3478?transport=tcp`, username, credential });
  }
  return servers;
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
    return { ok: true };
  } catch (error: unknown) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not ring them.',
    };
  }
}
