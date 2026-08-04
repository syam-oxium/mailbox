import { notFound, redirect } from 'next/navigation';
import { platform, ensureSeeded } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { normalizeMeetingCode } from '@email-platform/huddle';
import { MeetingRoom } from '@app/components/meet/meeting-room';

export const dynamic = 'force-dynamic';

/**
 * PUBLIC guest surface for standalone meetings (`/meet/<code>`) — the link members share with
 * people OUTSIDE the organisation. No account, no session: the unguessable code in the URL is the
 * whole credential (same model as the /sign/<token> signer surface). A guest enters their name on
 * the pre-join screen, previews camera/mic, and joins as an "Unverified" participant. A signed-in
 * member who opens the share link is bounced to their member room instead. Unknown codes 404
 * without leaking whether the meeting exists.
 */
export default async function GuestMeetingPage({ params }: { params: { code: string } }) {
  await ensureSeeded();
  const code = normalizeMeetingCode(params.code);
  if (!code) notFound();
  const meeting = await platform.meetings.getByCode(code);
  if (!meeting) notFound();

  // Members get the full in-app room (their real identity, their meetings list around it).
  if (getActor()) redirect(`/mail/meet/${code}`);

  return (
    <main className="flex h-dvh min-h-0 flex-col bg-background">
      <MeetingRoom mode="guest" code={meeting.code} title={meeting.title} />
    </main>
  );
}
