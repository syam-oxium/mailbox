import { safeEqual } from '@email-platform/crypto';

/**
 * Shared secret gating the /api/protocol/* endpoints (called only by the protocol-access daemon).
 * PROTOCOL_SECRET when set, else the existing INBOUND_SECRET — one secret for both daemons is the
 * default deployment posture; a separate PROTOCOL_SECRET tightens it without a compose change.
 */
export function protocolSecret(): string {
  return process.env.PROTOCOL_SECRET?.trim() || process.env.INBOUND_SECRET?.trim() || '';
}

/** Constant-time check of the daemon's x-protocol-secret header; false when no secret is set. */
export function authorizeProtocolRequest(request: Request): boolean {
  const secret = protocolSecret();
  if (!secret) return false;
  return safeEqual(request.headers.get('x-protocol-secret') ?? '', secret);
}
