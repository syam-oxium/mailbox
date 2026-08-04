/**
 * Huddle auth ticket (huddle plan §2.1) — the SFU has no session cookie, so webmail (which does)
 * mints a short-lived signed ticket in a server action. This module owns the PURE claims shape and
 * the PURE `verifyClaims` time/shape guard; the HMAC sign/verify BYTES live in a small crypto util in
 * the adapter layer (`adapters/outbound/ticket-crypto.ts`) so the domain stays free of node:crypto.
 */

import { normalizeEmail } from './huddle';

/**
 * The signed ticket claims. `exp` is an absolute expiry in epoch MILLISECONDS (server clock). A
 * ticket authorizes exactly one `{ userEmail, conversationId }` for a short TTL (~120s per §2.1).
 */
export interface HuddleTicketClaims {
  userEmail: string;
  conversationId: string;
  /** Absolute expiry, epoch ms. */
  exp: number;
  /**
   * Display name for identities the directory cannot resolve — set (server-side, sanitized) when a
   * meeting GUEST joins with a synthetic `@guest.meet` address. Absent for org members.
   */
  name?: string;
  /**
   * True for an outside (unverified) meeting guest. Only webmail's guest-ticket surface mints this,
   * and ONLY for `meeting:` conversations — a guest ticket for a chat conversation is never signed.
   */
  guest?: boolean;
}

/** Why a ticket was rejected — surfaced to the gateway so it can pick the right close code. */
export type TicketRejection = 'malformed' | 'expired';

export type VerifyClaimsResult =
  { ok: true; claims: HuddleTicketClaims } | { ok: false; reason: TicketRejection };

/** Whether `value` is a non-empty string. */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * PURE guard over already-parsed, already-signature-verified claims (huddle plan §2.1). Validates the
 * shape (both ids present, `exp` a finite number) and the expiry against the injected `nowMs` — the
 * domain never reads the clock itself. On success returns a NEW claims object with the email
 * normalized so downstream comparisons are stable. HMAC verification is done by the caller BEFORE
 * this (a tampered-but-well-formed payload never reaches here).
 */
export function verifyClaims(claims: unknown, nowMs: number): VerifyClaimsResult {
  if (claims == null || typeof claims !== 'object') {
    return { ok: false, reason: 'malformed' };
  }
  const { userEmail, conversationId, exp, name, guest } = claims as Record<string, unknown>;
  if (
    !isNonEmptyString(userEmail) ||
    !isNonEmptyString(conversationId) ||
    typeof exp !== 'number' ||
    !Number.isFinite(exp)
  ) {
    return { ok: false, reason: 'malformed' };
  }
  // The guest extras are OPTIONAL but strictly typed when present — a well-signed ticket carrying a
  // malformed extra is rejected rather than half-honored.
  if (name !== undefined && !isNonEmptyString(name)) return { ok: false, reason: 'malformed' };
  if (guest !== undefined && typeof guest !== 'boolean') return { ok: false, reason: 'malformed' };
  if (exp <= nowMs) {
    return { ok: false, reason: 'expired' };
  }
  return {
    ok: true,
    claims: {
      userEmail: normalizeEmail(userEmail),
      conversationId,
      exp,
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(guest !== undefined ? { guest } : {}),
    },
  };
}

/**
 * PURE builder for the claims payload given an issue time and TTL (both injected — no clock read).
 * Returned as-is for the crypto util to sign. Email is normalized so the signed bytes are stable.
 */
export function buildClaims(
  userEmail: string,
  conversationId: string,
  issuedAtMs: number,
  ttlMs: number,
  extras?: { name?: string; guest?: boolean },
): HuddleTicketClaims {
  return {
    userEmail: normalizeEmail(userEmail),
    conversationId,
    exp: issuedAtMs + ttlMs,
    ...(extras?.name !== undefined ? { name: extras.name.trim() } : {}),
    ...(extras?.guest !== undefined ? { guest: extras.guest } : {}),
  };
}
