import { notFound } from 'next/navigation';
import { resolveSignature } from '@email-platform/mailbox';
import { platform } from '@app/lib/platform';
import { ThreadView } from '@app/components/thread-view';
import { formatFullTime } from '@app/lib/ui-helpers';
import { toAttachmentView, rewriteCidReferences } from '@app/lib/attachment-view';
import { invitesForAttachments } from '@app/lib/calendar-invite';

export const dynamic = 'force-dynamic';

export default async function ThreadPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  let thread;
  try {
    thread = await platform.mailbox.getThread(params.id);
  } catch {
    notFound();
  }

  // Opening a conversation marks it read (Doc-1 SYS-MBX-004).
  for (const m of thread.messages) {
    if (!m.read) await platform.mailbox.markRead(m.id, true);
  }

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
    thread.messages.map(async (m) => ({
      id: m.id,
      from: m.from,
      to: m.to,
      receivedAt: m.receivedAt,
      time: formatFullTime(m.receivedAt),
      // Rewrite cid: inline-image references to attachment-serving URLs before render.
      body: rewriteCidReferences(m.body, m.id, m.attachments),
      attachments: (m.attachments ?? []).map((a) => toAttachmentView(m.id, a)),
      invites: await invitesForAttachments(platform.blobs, m.attachments, viewer, now),
    })),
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
