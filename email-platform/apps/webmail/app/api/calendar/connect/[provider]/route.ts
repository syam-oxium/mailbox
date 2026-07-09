import { NextResponse } from 'next/server';
import type { CalendarProvider } from '@email-platform/calendar';
import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { externalUrl } from '@app/lib/request-origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PROVIDERS = new Set<CalendarProvider>(['google', 'outlook']);
const STATE_COOKIE = 'ep_calcx_state';

/** Mirror the session cookie's Secure policy (see lib/session.ts) so state survives HTTP-only deploys. */
function useSecureCookie(): boolean {
  const override = process.env.SESSION_COOKIE_SECURE;
  if (override === 'true') return true;
  if (override === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

function backToCalendar(request: Request, params: Record<string, string>): URL {
  const url = externalUrl(request, '/mail/calendar');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url;
}

/**
 * Begin connecting an external calendar (SYS-CAL-009). Redirects the signed-in user to the provider's
 * OAuth consent screen, stashing an anti-CSRF `state` in an httpOnly cookie for the callback to verify.
 * If the provider isn't configured on this deployment, bounces back with a clear error param instead.
 */
export async function GET(
  request: Request,
  { params }: { params: { provider: string } },
): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return NextResponse.redirect(externalUrl(request, '/login'));

  const provider = params.provider as CalendarProvider;
  if (!PROVIDERS.has(provider)) {
    return NextResponse.redirect(backToCalendar(request, { calendarError: 'unknown_provider' }));
  }
  if (!platform.externalCalendar.isConfigured(provider)) {
    return NextResponse.redirect(
      backToCalendar(request, { calendarError: 'not_configured', provider }),
    );
  }

  // MUST be the externally registered callback URL — never derived from request.url (see request-origin).
  const redirectUri = externalUrl(request, `/api/calendar/connect/${provider}/callback`).toString();
  const state = crypto.randomUUID();

  try {
    const authorizeUrl = platform.externalCalendar.beginConnect({ provider, state, redirectUri });
    const res = NextResponse.redirect(authorizeUrl);
    res.cookies.set(STATE_COOKIE, `${provider}:${state}`, {
      httpOnly: true,
      sameSite: 'lax',
      secure: useSecureCookie(),
      path: '/',
      maxAge: 600,
    });
    return res;
  } catch {
    return NextResponse.redirect(
      backToCalendar(request, { calendarError: 'not_configured', provider }),
    );
  }
}
