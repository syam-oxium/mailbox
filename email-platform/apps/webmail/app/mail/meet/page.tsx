import { headers } from 'next/headers';
import { getActor } from '@app/lib/session';
import { platform } from '@app/lib/platform';
import { externalOriginFromHeaders } from '@app/lib/request-origin';
import type { Meeting } from '@email-platform/huddle';
import { MeetHome } from './meet-home';
import type { MeetingView } from './actions';

export const dynamic = 'force-dynamic';

/** How many past/ad-hoc meeting links to keep on the home list. */
const RECENT_LIMIT = 8;

/**
 * The MEET module home (Meet-style; huddle meetings): "New meeting" / join-by-code plus the
 * signed-in user's upcoming scheduled meetings and recent links. Auth comes from the /mail layout
 * (redirects to /login); this page only loads the user's meetings server-side.
 */
export default async function MeetPage() {
  const actor = getActor();
  const origin = externalOriginFromHeaders(headers());
  const all = actor ? await platform.meetings.list() : [];
  const mine = all.filter((m) => m.createdBy === actor!.email.toLowerCase());

  const toView = (m: Meeting): MeetingView => ({
    code: m.code,
    ...(m.title !== undefined ? { title: m.title } : {}),
    createdBy: m.createdBy,
    createdAt: m.createdAt,
    ...(m.scheduledFor !== undefined ? { scheduledFor: m.scheduledFor } : {}),
    path: `/mail/meet/${m.code}`,
    shareUrl: `${origin}/meet/${m.code}`,
  });

  // Upcoming scheduled meetings (soonest first, still-relevant only), then recent ad-hoc links.
  const nowMs = Date.now();
  const upcoming = mine
    .filter((m) => m.scheduledFor && new Date(m.scheduledFor).getTime() > nowMs - 60 * 60 * 1000)
    .sort((a, b) => a.scheduledFor!.localeCompare(b.scheduledFor!));
  const recent = mine
    .filter((m) => !upcoming.includes(m))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, RECENT_LIMIT);

  return <MeetHome meetings={[...upcoming, ...recent].map(toView)} />;
}
