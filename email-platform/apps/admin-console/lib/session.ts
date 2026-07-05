import { cookies, type UnsafeUnwrappedCookies } from 'next/headers';
import type { Role } from '@email-platform/contracts';
import { platform } from './platform';

export const SESSION_COOKIE = 'ep_admin_session';

export interface Actor {
  userId: string;
  email: string;
  roles: Role[];
  phishingResistant: boolean;
}

export function getActor(): Actor | null {
  const token = (cookies() as unknown as UnsafeUnwrappedCookies).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = platform.sessions.verify(token);
  if (!claims) return null;
  return {
    userId: claims.userId,
    email: claims.email,
    roles: claims.roles,
    phishingResistant: claims.phishingResistant,
  };
}

/**
 * Whether to set the `Secure` cookie attribute. Defaults to on in production, but can be forced with
 * `SESSION_COOKIE_SECURE=true|false`. Browsers silently drop a `Secure` cookie over plain HTTP, so a
 * production deployment temporarily served over HTTP must set `SESSION_COOKIE_SECURE=false` or logins
 * won't persist. Flip it back to `true` (or remove it) once the site is reachable over HTTPS.
 */
function useSecureCookie(): boolean {
  const override = process.env.SESSION_COOKIE_SECURE;
  if (override === 'true') return true;
  if (override === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

export function setSessionCookie(token: string): void {
  (cookies() as unknown as UnsafeUnwrappedCookies).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: useSecureCookie(),
    path: '/',
    maxAge: 60 * 60 * 12,
  });
}

export function clearSessionCookie(): void {
  (cookies() as unknown as UnsafeUnwrappedCookies).delete(SESSION_COOKIE);
}
