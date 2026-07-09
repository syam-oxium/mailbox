import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import type { ExternalMailProvider } from '@email-platform/external-mailbox';
import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { externalUrl } from '@app/lib/request-origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PROVIDERS = new Set<ExternalMailProvider>(['gmail', 'outlook']);
const STATE_COOKIE = 'ep_mailcx_state';

function backToSettings(request: Request, params: Record<string, string>): URL {
  const url = externalUrl(request, '/mail/settings');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url;
}

/**
 * OAuth callback for an external email account connect (SYS-EXT-001). Verifies the `state` against
 * the cookie set at the start of the flow, exchanges the `code` for tokens, proves IMAP/SMTP access,
 * persists the account, and returns the user to Settings with a success or error param. The state
 * cookie is always cleared.
 */
export async function GET(
  request: Request,
  { params }: { params: { provider: string } },
): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return NextResponse.redirect(externalUrl(request, '/login'));

  const provider = params.provider as ExternalMailProvider;
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieState = cookies().get(STATE_COOKIE)?.value;

  const finish = (search: Record<string, string>): Response => {
    const res = NextResponse.redirect(backToSettings(request, search));
    res.cookies.delete(STATE_COOKIE);
    return res;
  };

  if (!PROVIDERS.has(provider)) return finish({ mailError: 'unknown_provider' });
  // The provider can also bounce back with an OAuth error (e.g. the user declined consent).
  const oauthError = url.searchParams.get('error');
  if (oauthError) return finish({ mailError: 'declined', provider });
  if (!code || !state || cookieState !== `${provider}:${state}`) {
    return finish({ mailError: 'state_mismatch', provider });
  }

  // MUST byte-match the redirect_uri sent in the authorize step (and the registered one).
  const redirectUri = externalUrl(request, `/api/mail/connect/${provider}/callback`).toString();

  try {
    const view = await platform.externalMail.completeConnect({
      ownerEmail: actor.email,
      provider,
      code,
      redirectUri,
    });
    return finish({ mailConnected: view.accountEmail });
  } catch {
    return finish({ mailError: 'connect_failed', provider });
  }
}
