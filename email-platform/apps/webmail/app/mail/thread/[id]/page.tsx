import { notFound } from 'next/navigation';
import { resolveSignature } from '@email-platform/mailbox';
import { platform } from '@app/lib/platform';
import { ThreadView } from '@app/components/thread-view';
import { formatFullTime } from '@app/lib/ui-helpers';
import { visibleAttachmentViews, rewriteCidReferences } from '@app/lib/attachment-view';
import { invitesForAttachments } from '@app/lib/calendar-invite';

export const dynamic = 'force-dynamic';

/**
 * Recover the stored threadId from the URL segment.
 *
 * A threadId is a bare RFC 5322 Message-ID, so it can contain `/`, `%`, `#`, `?` and `@` — all of
 * which must be percent-encoded to survive a single path segment (see `threadHref`). This runtime
 * does NOT decode dynamic route params, so the page decodes them itself; without this, an encoded
 * id never matches the stored one and the thread 404s (the "tapped the notification, got 404" bug).
 *
 * Decoding is defensive on purpose: a legacy unencoded link decodes to itself, and an id holding a
 * literal `%` that is not a valid escape would throw, so that case falls back to the raw segment
 * rather than 404ing a thread that does exist.
 */
function decodeThreadId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export default async function ThreadPage({ params }: { params: { id: string } }) {
  const threadId = decodeThreadId(params.id);
  let thread;
  try {
    thread = await platform.mailbox.getThread(threadId);
  } catch {
    notFound();
  }

  // Opening a conversation marks it read (Doc-1 SYS-MBX-004) in a SINGLE write. Marking each
  // message individually rewrote the whole mailbox document once per message — the dominant cost
  // of opening a thread.
  const unread = thread.messages.filter((m) => !m.read).map((m) => m.id);
  if (unread.length > 0) await platform.mailbox.markManyRead(unread, true);

  const allLabels = await platform.repo.labels();
  const nameById = new Map(allLabels.map((l) => [l.id, l.name]));
  const labelIds = new Set<string>();
  for (const m of thread.messages) for (const id of m.labelIds ?? []) labelIds.add(id);
  const labels = [...labelIds].map((id) => nameById.get(id) ?? id);

  const settings = await platform.repo.getSettings();
  const signatureHtml = resolveSignature(settings, platform.owner)?.html ?? '';

  const viewer = platform.owner;
  const now = new Date();
  const messages = await Promise.all(
    thread.messages.map(async (m) => {
      const invites = await invitesForAttachments(
        platform.blobs,
        m.attachments,
        viewer,
        now,
        // Overlay the viewer's stored RSVP so an accepted invite doesn't render "Awaiting" forever.
        (uid) => platform.calendar.findByUid(platform.calendarId, uid),
      );
      const inviteIds = new Set(invites.map((i) => i.attachmentId));
      return {
        id: m.id,
        from: m.from,
        to: m.to,
        receivedAt: m.receivedAt,
        time: formatFullTime(m.receivedAt),
        // Rewrite cid: inline-image references to attachment-serving URLs before render.
        body: rewriteCidReferences(m.body, m.id, m.attachments),
        // Real attachments only — inline images (rendered in the body) and invite .ics are excluded.
        attachments: visibleAttachmentViews(m.id, m.body, m.attachments, inviteIds),
        invites,
      };
    }),
  );

  return (
    <div className="h-full">
      <ThreadView
        signatureHtml={signatureHtml}
        thread={{
          threadId: thread.threadId,
          subject: thread.subject,
          messages,
        }}
        labels={labels}
        backHref="/mail/Inbox"
      />
    </div>
  );
}
