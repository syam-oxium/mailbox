import Link from 'next/link';
import { platform, ensureSeeded } from '@app/lib/platform';
import { Badge, Button, Card, CardContent } from '@email-platform/ui';
import { MessageSquare, Users, TrendingUp, Inbox } from 'lucide-react';
import { PageShell } from '@app/components/page-shell';
import { formatMoney, formatRelative } from './crm-lib';
import { loadConversations } from './crm-vm';

export const dynamic = 'force-dynamic';

/** CRM overview: the shared inbox's queue depth, the pipeline's worth, and what just came in. */
export default async function CrmPage() {
  await ensureSeeded();

  const [overview, conversations, pipelines] = await Promise.all([
    platform.crm.overview(),
    loadConversations(),
    platform.crm.pipelines.listPipelines(),
  ]);
  // Mixed currencies across pipelines can't be summed into one figure; the headline uses the first
  // pipeline's currency and the per-pipeline breakdown below carries the rest.
  const currency = pipelines[0]?.currency ?? 'USD';
  const recent = conversations.slice(0, 6);

  const stats = [
    { label: 'Open conversations', value: String(overview.openConversations), icon: MessageSquare },
    { label: 'Unassigned', value: String(overview.unassignedConversations), icon: Inbox },
    { label: 'Contacts', value: String(overview.contacts), icon: Users },
    {
      label: 'Open pipeline',
      value: formatMoney(overview.openPipelineValueMinor, currency),
      icon: TrendingUp,
    },
  ];

  return (
    <PageShell
      title="WhatsApp CRM"
      description="Your shared WhatsApp inbox, contacts and sales pipelines in one place."
      width="wide"
      actions={
        <Button asChild size="sm">
          <Link href="/mail/crm/inbox">Open inbox</Link>
        </Button>
      }
    >
      {!overview.whatsappConnected && (
        <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          <p className="font-medium">WhatsApp is not connected yet.</p>
          <p className="mt-0.5 text-muted-foreground">
            Add your Meta Cloud API credentials to start sending and receiving.{' '}
            <Link href="/mail/crm/settings" className="underline underline-offset-2">
              Open CRM settings
            </Link>
            .
          </p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="flex items-center gap-3 p-4">
              <span className="rounded-lg bg-muted p-2 text-muted-foreground">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xl font-medium leading-tight">{value}</span>
                <span className="block truncate text-xs text-muted-foreground">{label}</span>
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl">Recent conversations</h2>
            <p className="text-sm text-muted-foreground">
              {overview.messagesLast7Days} messages in the last 7 days.
            </p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/mail/crm/inbox">View all</Link>
          </Button>
        </div>

        {recent.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No conversations yet. They appear here as soon as someone messages your WhatsApp number.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {recent.map((conversation) => (
              <li key={conversation.id}>
                <Link
                  href={`/mail/crm/inbox?c=${encodeURIComponent(conversation.id)}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">
                        {conversation.contact.name}
                      </span>
                      {conversation.unreadCount > 0 && (
                        <Badge className="h-5 px-1.5 text-[11px]">{conversation.unreadCount}</Badge>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {conversation.lastMessageText ?? 'No messages yet'}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatRelative(conversation.lastMessageAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {pipelines.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 font-serif text-xl">Pipelines</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {await Promise.all(
              pipelines.map(async (pipeline) => {
                const deals = await platform.crm.pipelines.listDeals(pipeline.id);
                const open = deals.filter((d) => d.status === 'open');
                const total = open.reduce((sum, d) => sum + d.valueMinor, 0);
                return (
                  <Card key={pipeline.id}>
                    <CardContent className="p-4">
                      <Link
                        href="/mail/crm/pipelines"
                        className="text-sm font-medium hover:underline"
                      >
                        {pipeline.name}
                      </Link>
                      <p className="mt-1 text-2xl font-medium leading-tight">
                        {formatMoney(total, pipeline.currency)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {open.length} open {open.length === 1 ? 'deal' : 'deals'}
                      </p>
                    </CardContent>
                  </Card>
                );
              }),
            )}
          </div>
        </section>
      )}
    </PageShell>
  );
}
