import { notFound } from 'next/navigation';
import { getActor } from '@app/lib/session';
import { platform } from '@app/lib/platform';
import { normalizeMeetingCode } from '@email-platform/huddle';
import { MeetingRoom } from '@app/components/meet/meeting-room';

export const dynamic = 'force-dynamic';

/**
 * The signed-in MEMBER's meeting room (`/mail/meet/<code>`): pre-join preview → the call. Auth is
 * enforced by the /mail layout; the meeting must exist (unknown codes 404 without leaking which
 * codes do). Outside guests use the public `/meet/<code>` page instead.
 */
export default async function MemberMeetingPage({ params }: { params: { code: string } }) {
  const actor = getActor();
  const code = normalizeMeetingCode(params.code);
  if (!code) notFound();
  const meeting = await platform.meetings.getByCode(code);
  if (!meeting) notFound();

  return (
    <div className="h-full min-h-0">
      <MeetingRoom
        mode="member"
        code={meeting.code}
        title={meeting.title}
        myEmail={actor?.email ?? ''}
      />
    </div>
  );
}
