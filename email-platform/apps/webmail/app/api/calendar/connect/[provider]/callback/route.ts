import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import type { CalendarProvider } from '@email-platform/calendar';
import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PROVIDERS = new Set<CalendarProvider>(['google', 'outlook']);
const STATE_COOKIE = 'ep_calcx_state';

function backToCalendar(request: Request, params: Record<string, string>): URL {
  const url = new URL('/mail/calendar', request.url);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url;
}

/**
 * OAuth callback for an external calendar connect (SYS-CAL-009). Verifies the `state` against the
 * cookie set at the start of the flow, exchanges the `code` for tokens, persists the connection, and
 * returns the user to the calendar with a success or error param. The state cookie is always cleared.
 */
export async function GET(
  request: Request,
  { params }: { params: { provider: string } },
): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return NextResponse.redirect(new URL('/login', request.url));

  const provider = params.provider as CalendarProvider;
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieState = cookies().get(STATE_COOKIE)?.value;

  const finish = (search: Record<string, string>): Response => {
    const res = NextResponse.redirect(backToCalendar(request, search));
    res.cookies.delete(STATE_COOKIE);
    return res;
  };

  if (!PROVIDERS.has(provider)) return finish({ calendarError: 'unknown_provider' });
  // The provider can also bounce back with an OAuth error (e.g. the user declined consent).
  const oauthError = url.searchParams.get('error');
  if (oauthError) return finish({ calendarError: 'declined', provider });
  if (!code || !state || cookieState !== `${provider}:${state}`) {
    return finish({ calendarError: 'state_mismatch', provider });
  }

  const redirectUri = new URL(`/api/calendar/connect/${provider}/callback`, request.url).toString();

  try {
    await platform.externalCalendar.completeConnect({
      ownerEmail: actor.email,
      provider,
      code,
      redirectUri,
    });
  } catch {
    return finish({ calendarError: 'connect_failed', provider });
  }
  return finish({ calendarConnected: provider });
}
