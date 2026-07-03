import { randomToken, safeEqual, sha256Hex } from '@email-platform/crypto';
import type { Role } from '@email-platform/contracts';

export interface SessionClaims {
  userId: string;
  /** The account's email — carried in the session so per-user resources resolve without a DB hit. */
  email: string;
  roles: Role[];
  /** Whether the session was established with a phishing-resistant factor (Doc-1 SYS-SEC-001). */
  phishingResistant: boolean;
  issuedAt: number;
  expiresAt: number;
}

export interface Session extends SessionClaims {
  token: string;
}

const DEFAULT_TTL_MS = 1000 * 60 * 60 * 12;

/**
 * Opaque session token store contract. A real adapter persists to Redis; the in-memory map here
 * is the testable default. Tokens are random and only their hash is stored.
 */
export class SessionStore {
  private readonly byHash = new Map<string, SessionClaims>();

  issue(claims: Omit<SessionClaims, 'issuedAt' | 'expiresAt'>, ttlMs = DEFAULT_TTL_MS): Session {
    const token = randomToken(32);
    const issuedAt = Date.now();
    const full: SessionClaims = { ...claims, issuedAt, expiresAt: issuedAt + ttlMs };
    this.byHash.set(sha256Hex(token), full);
    return { ...full, token };
  }

  verify(token: string): SessionClaims | null {
    const claims = this.byHash.get(sha256Hex(token));
    if (!claims) return null;
    if (Date.now() > claims.expiresAt) {
      this.byHash.delete(sha256Hex(token));
      return null;
    }
    return claims;
  }

  revoke(token: string): void {
    this.byHash.delete(sha256Hex(token));
  }

  /** Constant-time compare for any places that compare opaque secrets directly. */
  static matches(a: string, b: string): boolean {
    return safeEqual(a, b);
  }
}
