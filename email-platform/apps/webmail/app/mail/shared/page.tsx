import { platform, ensureSeeded } from '@app/lib/platform';
import { SharedConversationRow } from './shared-conversation-row';
import { TriageNav } from './triage-views';
import { paramsToViewState } from '@app/lib/view-model';
import { PageShell } from '@app/components/page-shell';

export const dynamic = 'force-dynamic';

export default async function SharedPage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await props.searchParams;
  await ensureSeeded();
  const view = paramsToViewState(
    new URLSearchParams(
      Object.entries(searchParams ?? {}).flatMap(([k, v]) =>
        typeof v === 'string' ? [[k, v]] : [],
      ),
    ),
  ).view;
  const conversations = await platform.shared.listConversations(platform.sharedMailboxId);
  const rows = conversations.map((c) => ({
    id: c.id,
    subject: c.subject,
    state: c.state,
    assignee: c.assigneeUserId,
  }));

  return (
    <PageShell
      title="Team inbox — Support"
      description="A shared mailbox with assignment, workflow states, internal notes, and live collision detection."
      width="wide"
    >
      <div className="mb-6">
        <TriageNav current={view} />
      </div>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-muted-foreground">
          No conversations.
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((c) => (
            <SharedConversationRow key={c.id} convo={c} />
          ))}
        </ul>
      )}
    </PageShell>
  );
}
