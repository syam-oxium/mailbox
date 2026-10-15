import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { platform, ensureSeeded } from '@app/lib/platform';
import { isSharePasswordRequired } from '@email-platform/drive/domain/share';
import { ShareUnlock } from './share-unlock';
import { ShareView } from './share-view';
import { shareCookieName } from './share-cookie';

export const dynamic = 'force-dynamic';

/**
 * PUBLIC share surface (SYS-DRV-002): the token in the URL is the whole credential — whoever
 * holds the link has no account here. A locked link renders the password prompt instead; every
 * other failure (unknown, revoked, expired, trashed, deleted) 404s identically, so a link can
 * never be used to probe what a Drive contains.
 */
export default async function SharePage({
  params,
  searchParams,
}: {
  params: { token: string };
  searchParams: { folder?: string };
}) {
  await ensureSeeded();
  const grant = cookies().get(shareCookieName(params.token))?.value ?? null;
  const folderId = searchParams.folder ?? null;

  try {
    const view = await platform.driveShares.openShare(params.token, { grant }, folderId);
    return <ShareView token={params.token} view={view} />;
  } catch (error: unknown) {
    if (isSharePasswordRequired(error)) {
      return <ShareUnlock token={params.token} />;
    }
    notFound();
  }
}
