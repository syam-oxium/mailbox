'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { platform, ensureSeeded } from '@app/lib/platform';
import { useSecureCookie } from '@app/lib/session';
import type { ActionResult } from '@app/lib/action-types';
import { SHARE_GRANT_MAX_AGE_SECONDS, shareCookieName } from './share-cookie';

/**
 * Trade the link password for an unlock grant (SYS-DRV-002). The password is typed once here and
 * never again: what the browser keeps — and replays on page loads and downloads — is the grant,
 * in an httpOnly cookie. Rotating or clearing the link's password invalidates it server-side.
 */
export async function unlockShareLink(token: string, password: string): Promise<ActionResult> {
  await ensureSeeded();
  try {
    const { grant } = await platform.driveShares.unlockShare(token, password);
    if (grant !== '') {
      cookies().set(shareCookieName(token), grant, {
        httpOnly: true,
        sameSite: 'lax',
        secure: useSecureCookie(),
        path: '/',
        maxAge: SHARE_GRANT_MAX_AGE_SECONDS,
      });
    }
    revalidatePath(`/s/${token}`);
    return { ok: true };
  } catch (error: unknown) {
    // The service's messages are already written for a stranger ("That password is not correct.").
    return { ok: false, message: error instanceof Error ? error.message : 'Something went wrong.' };
  }
}
