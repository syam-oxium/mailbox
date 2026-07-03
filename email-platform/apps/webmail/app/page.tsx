import { redirect } from 'next/navigation';
import { getActor } from '@app/lib/session';

export const dynamic = 'force-dynamic';

export default function Home() {
  redirect(getActor() ? '/mail' : '/login');
}
