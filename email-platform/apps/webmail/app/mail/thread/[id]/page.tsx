import { notFound } from 'next/navigation';
import { platform } from '@app/lib/platform';
import { ThreadView } from '@app/components/thread-view';
import { formatFullTime } from '@app/lib/ui-helpers';
import { toAttachmentView } from '@app/lib/attachment-view';

export const dynamic = 'force-dynamic';

export default async function ThreadPage({ params }: { params: { id: string } }) {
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

  return (
    <div className="h-full">
      <ThreadView
        thread={{
          threadId: thread.threadId,
          subject: thread.subject,
          messages: thread.messages.map((m) => ({
            id: m.id,
            from: m.from,
            to: m.to,
            receivedAt: m.receivedAt,
            time: formatFullTime(m.receivedAt),
            body: m.body,
            attachments: (m.attachments ?? []).map((a) => toAttachmentView(m.id, a)),
          })),
        }}
        labels={labels}
        backHref="/mail/Inbox"
      />
    </div>
  );
}
