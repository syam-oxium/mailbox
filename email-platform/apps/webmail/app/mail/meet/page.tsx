import { headers } from 'next/headers';
import { getActor } from '@app/lib/session';
import { platform } from '@app/lib/platform';
import { externalOriginFromHeaders } from '@app/lib/request-origin';
import { normalizeMeetingCode, type Meeting } from '@email-platform/huddle';
import { MeetHome } from './meet-home';
import type { MeetingView } from './actions';

export const dynamic = 'force-dynamic';

/** How many past/ad-hoc meeting links to keep on the home list. */
const RECENT_LIMIT = 8;
/** How far ahead (days) the calendar is scanned for scheduled meetings. */
const UPCOMING_WINDOW_DAYS = 21;

/**
 * The MEET module home (Meet-style; huddle meetings): "New meeting" / join-by-code plus the
 * signed-in user's upcoming meetings and recent links. "Upcoming" is DERIVED from the calendar —
 * scheduling happens in the calendar module (the `?meet=` hand-off), so any calendar event whose
 * conferencing URL is one of our `/meet/<code>` links shows here with its real date. Auth comes
 * from the /mail layout (redirects to /login).
 */
export default async function MeetPage() {
  const actor = getActor();
  const origin = externalOriginFromHeaders(headers());

  const toView = (m: {
    code: string;
    title?: string;
    createdBy: string;
    createdAt: string;
    scheduledFor?: string;
  }): MeetingView => ({
    code: m.code,
    ...(m.title !== undefined ? { title: m.title } : {}),
    createdBy: m.createdBy,
    createdAt: m.createdAt,
    ...(m.scheduledFor !== undefined ? { scheduledFor: m.scheduledFor } : {}),
    path: `/mail/meet/${m.code}`,
    shareUrl: `${origin}/meet/${m.code}`,
  });

  // Upcoming: calendar events in the window whose conferencing link is a /meet/<code> URL.
  const now = new Date();
  const windowEnd = new Date(now.getTime() + UPCOMING_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const upcomingByCode = new Map<string, MeetingView>();
  if (actor) {
    const occurrences = await platform.calendar.occurrencesInRange(
      platform.calendarId,
      now,
      windowEnd,
    );
    for (const occ of occurrences) {
      const code = occ.event.conferencing ? normalizeMeetingCode(occ.event.conferencing) : null;
      // First (soonest) occurrence per meeting wins; occurrences come ordered by the service scan.
      if (!code || upcomingByCode.has(code)) continue;
      upcomingByCode.set(
        code,
        toView({
          code,
          title: occ.event.summary,
          createdBy: occ.event.organizer,
          createdAt: occ.start.toISOString(),
          scheduledFor: occ.start.toISOString(),
        }),
      );
    }
  }

  // Recent links: meetings the user created that are not already listed as upcoming.
  const all: Meeting[] = actor ? await platform.meetings.list() : [];
  const recent = all
    .filter((m) => m.createdBy === actor!.email.toLowerCase() && !upcomingByCode.has(m.code))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, RECENT_LIMIT)
    .map(toView);

  const upcoming = [...upcomingByCode.values()].sort((a, b) =>
    a.scheduledFor!.localeCompare(b.scheduledFor!),
  );

  return <MeetHome meetings={[...upcoming, ...recent]} />;
}
