import { redirect } from 'next/navigation';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const completed = await platform.identity.service.genesisCompleted();
  if (!completed) redirect('/genesis');
  if (!getActor()) redirect('/login');
  redirect('/dashboard');
}
