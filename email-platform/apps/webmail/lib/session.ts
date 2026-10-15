import { cookies } from 'next/headers';
import type { Role } from '@email-platform/contracts';
import { platform } from './platform';

export const SESSION_COOKIE = 'ep_webmail_session';

export interface Actor {
  userId: string;
  email: string;
  roles: Role[];
  phishingResistant: boolean;
  /** When this session was issued (epoch ms) — i.e. when the user last logged in. */
  issuedAt: number;
}

export function getActor(): Actor | null {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = platform.sessions.verify(token);
  if (!claims) return null;
  return {
    userId: claims.userId,
    email: claims.email,
    roles: claims.roles,
    phishingResistant: claims.phishingResistant,
    issuedAt: claims.issuedAt,
  };
}

/** The mailbox owner (email) for the current request, or null when unauthenticated. */
export function currentOwner(): string | null {
  return getActor()?.email ?? null;
}

/**
 * Whether to set the `Secure` cookie attribute. Defaults to on in production, but can be forced with
 * `SESSION_COOKIE_SECURE=true|false`. This override exists because a `Secure` cookie is silently
 * dropped by browsers over plain HTTP — so a production deployment that is (temporarily) served over
 * HTTP must set `SESSION_COOKIE_SECURE=false` or logins won't persist. Flip it back to `true` (or
 * remove it) once the site is reachable over HTTPS. Exported so every cookie this app sets —
 * the session, and the Drive share-link unlock grants — follows one rule.
 */
export function useSecureCookie(): boolean {
  const override = process.env.SESSION_COOKIE_SECURE;
  if (override === 'true') return true;
  if (override === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

export function setSessionCookie(token: string): void {
  cookies().set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: useSecureCookie(),
    path: '/',
    maxAge: 60 * 60 * 12,
  });
}

export function clearSessionCookie(): void {
  cookies().delete(SESSION_COOKIE);
}
