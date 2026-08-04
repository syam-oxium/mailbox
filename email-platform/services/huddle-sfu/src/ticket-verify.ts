/**
 * Ticket verification for the SFU gateway (huddle plan §2.1, §5.2 step 1). The SFU has no session
 * cookie; webmail mints a short-lived HMAC-SHA256 ticket (`signTicket`) that binds a single
 * `{ userEmail, conversationId }` for a ~120s TTL. On connect the gateway reads `?token=` and calls
 * this to verify the signature + expiry. The heavy lifting (constant-time MAC compare + the pure
 * shape/expiry guard) lives in `@email-platform/huddle`; this module only reads the shared secret
 * from the environment and adapts the result into a gateway-friendly shape.
 */
import { verifyTicket, type HuddleTicketClaims } from '@email-platform/huddle';

/** The verified caller identity extracted from a valid ticket — everything the gateway needs. */
export interface VerifiedTicket {
  userEmail: string;
  conversationId: string;
  /** Guest display name (standalone-meeting guests only). */
  name?: string;
  /** True when the ticket was minted for an unverified meeting guest. */
  guest?: boolean;
}

export type TicketVerifyResult = { ok: true; ticket: VerifiedTicket } | { ok: false };

/**
 * Verify a raw `?token=` string against `HUDDLE_TICKET_SECRET` and the current wall clock. Returns
 * the `{ userEmail, conversationId }` on success; on ANY failure (missing/tampered signature, bad
 * shape, expired) returns `{ ok: false }` so the caller closes the socket with 4401 — the reason is
 * deliberately not leaked to the client. `nowMs` is injectable for tests; defaults to `Date.now()`.
 */
export function verifyGatewayTicket(
  token: string | undefined,
  secret: string,
  nowMs: number = Date.now(),
): TicketVerifyResult {
  if (!token) return { ok: false };
  const result = verifyTicket(token, secret, nowMs);
  if (!result.ok) return { ok: false };
  const claims: HuddleTicketClaims = result.claims;
  return {
    ok: true,
    ticket: {
      userEmail: claims.userEmail,
      conversationId: claims.conversationId,
      ...(claims.name !== undefined ? { name: claims.name } : {}),
      ...(claims.guest !== undefined ? { guest: claims.guest } : {}),
    },
  };
}
