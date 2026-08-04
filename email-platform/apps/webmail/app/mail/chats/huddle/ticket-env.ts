import 'server-only';
import { createHmac } from 'node:crypto';
import type { HuddleKind } from '@email-platform/huddle';

/**
 * Shared server-side ticket/ICE wiring for EVERY huddle surface — the chat-conversation actions
 * (`./actions.ts`), the standalone-meeting actions (`app/mail/meet/actions.ts`), and the public
 * guest-ticket route (`app/api/meet/ticket`). One implementation so what each surface signs and
 * hands the browser is identical: same env vars, same TURN credential scheme, same TTLs. Plain
 * server module (NOT `'use server'`): these are helpers, not actions, and must never be callable
 * from the client.
 */

/** Ticket TTL — ~120s per §2.1: long enough to open the WS + join, short enough to limit replay. */
export const TICKET_TTL_MS = 120_000;

/** Default STUN/WS wiring for M0 (STUN-only ICE; WS rides 443 via Caddy at `/huddle/ws`, §5.7). */
const DEFAULT_STUN_HOST = 'localhost';
const DEFAULT_WS_URL = '/huddle/ws';

/**
 * TURN credential TTL. The coturn ephemeral-credential (REST) scheme encodes the expiry directly in
 * the username (`<unixExpiry>:<email>`); coturn rejects the cred once that timestamp passes. Kept
 * short (10 min) — long enough to outlast the join handshake and re-ICE, short enough that a leaked
 * cred is near-useless. Independent of the ~120s ticket TTL: TURN creds must survive the whole
 * call, the ticket only the WS open.
 */
const TURN_CRED_TTL_MS = 600_000;

/**
 * A single ICE server entry as consumed by `RTCPeerConnection({ iceServers })`. STUN entries carry
 * only `urls`; TURN entries additionally carry the time-limited `username`/`credential` pair (§6).
 */
export interface IceServer {
  urls: string;
  username?: string;
  credential?: string;
}

/** What the client needs to open the huddle WS and start the media engine. */
export interface HuddleTicket {
  token: string;
  wsUrl: string;
  iceServers: IceServer[];
  /**
   * The huddle's kind, resolved server-side. It selects the client media path: `dm` keeps the P2P
   * `RTCPeerConnection`, `channel` (and every standalone meeting) runs through the mediasoup SFU.
   * Sent verbatim in the `join` payload — the gateway trusts the persisted huddle kind over it.
   */
  kind: HuddleKind;
}

/**
 * The shared ticket-signing secret. Read at call time (never at module load) so a missing secret
 * fails the request rather than the build, and fails LOUDLY — an unsigned ticket must never reach
 * the gateway.
 */
export function ticketSecret(): string {
  const secret = process.env.HUDDLE_TICKET_SECRET?.trim();
  if (!secret) throw new Error('HUDDLE_TICKET_SECRET is not configured');
  return secret;
}

/**
 * Derive a coturn ephemeral (REST) TURN credential for `userEmail`, valid until `now +
 * TURN_CRED_TTL_MS` (§6): `username = <unixExpiry>:<userEmail>`, `credential =
 * base64(HMAC-SHA1(TURN_SECRET, username))`. coturn recomputes the same HMAC from its
 * `--static-auth-secret`, so no static TURN password ever reaches the browser. The digest is base64
 * (NOT base64url) and SHA1 per the coturn spec — deliberately different from the ticket's
 * base64url/SHA256.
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
 * ICE config for the browser. Always includes the STUN server (direct-path discovery). When
 * `TURN_SECRET` is configured it ALSO appends TURN relay entries (UDP + TCP on 3478) with per-user,
 * time-limited HMAC creds so restrictive-NAT clients get a working media path. TCP is the fix for
 * UDP-blocking networks; `iceTransportPolicy` stays 'all' so UDP-capable clients still prefer the
 * fast direct path.
 */
export function iceServers(userEmail: string, nowMs: number): IceServer[] {
  const host = process.env.HUDDLE_STUN_HOST?.trim() || DEFAULT_STUN_HOST;
  const servers: IceServer[] = [{ urls: `stun:${host}:3478` }];

  const turnHost = process.env.HUDDLE_TURN_HOST?.trim() || host;
  const turnSecret = process.env.TURN_SECRET?.trim();
  if (turnSecret) {
    const { username, credential } = turnCredential(turnSecret, userEmail, nowMs);
    servers.push({ urls: `turn:${turnHost}:3478?transport=udp`, username, credential });
    servers.push({ urls: `turn:${turnHost}:3478?transport=tcp`, username, credential });
  }
  return servers;
}

/** The gateway WebSocket URL the client opens with `?token=<ticket>` (Caddy `/huddle/ws` default). */
export function wsUrl(): string {
  return process.env.HUDDLE_WS_URL?.trim() || DEFAULT_WS_URL;
}
