/**
 * HMAC sign/verify BYTES for the huddle ticket (huddle plan §2.1) — the only place node:crypto is
 * used for tickets, isolated in the adapter layer so the ticket DOMAIN stays pure. A ticket is
 * `base64url(json(claims)).base64url(hmacSha256(secret, payload))`; verify recomputes the MAC with a
 * constant-time compare, then hands the parsed claims to the pure `verifyClaims` guard for the
 * shape/expiry check. The secret is passed in (never read from the environment here).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  verifyClaims,
  type HuddleTicketClaims,
  type VerifyClaimsResult,
} from '../../domain/ticket';

function b64urlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function hmac(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/**
 * Sign claims into a compact `<payload>.<mac>` ticket string. `payload` is base64url(JSON) so the
 * gateway can parse it back; `mac` binds it to the shared secret. Pure given its inputs — no clock.
 */
export function signTicket(claims: HuddleTicketClaims, secret: string): string {
  const payload = b64urlEncode(JSON.stringify(claims));
  return `${payload}.${hmac(secret, payload)}`;
}

/**
 * Verify a ticket string against the secret and the injected `nowMs`. Returns the same
 * `VerifyClaimsResult` union as the pure guard: a bad/missing signature is reported as `malformed`
 * (indistinguishable to the caller from a shape error — the gateway closes 4401 either way). The MAC
 * compare is constant-time; only after it passes are the parsed claims run through `verifyClaims`.
 */
export function verifyTicket(token: string, secret: string, nowMs: number): VerifyClaimsResult {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return { ok: false, reason: 'malformed' };
  const payload = token.slice(0, dot);
  const providedMac = token.slice(dot + 1);
  const expectedMac = hmac(secret, payload);
  if (!constantTimeEqual(providedMac, expectedMac)) {
    return { ok: false, reason: 'malformed' };
  }
  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  return verifyClaims(claims, nowMs);
}

/** Length-safe constant-time string compare (avoids leaking the MAC via early-exit timing). */
function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
