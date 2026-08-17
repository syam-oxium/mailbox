import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@email-platform/ui';
import { ShieldAlert, Mail } from 'lucide-react';
import { ensureSecuritySeeded } from '@app/lib/platform';
import { listQuarantineEntries, quarantineSource } from '@app/lib/quarantine-client';
import { PageShell } from '@app/components/page-shell';
import { QuarantineActions } from '@app/components/quarantine-actions';

export const dynamic = 'force-dynamic';

const STATE_LABEL: Record<
  string,
  { text: string; variant: 'secondary' | 'destructive' | 'outline' }
> = {
  pending_review: { text: 'Pending review', variant: 'destructive' },
  released: { text: 'Released', variant: 'secondary' },
  denied: { text: 'Denied', variant: 'outline' },
};

export default async function QuarantinePage() {
  // The durable quarantine lives in WEBMAIL (sole store + mailbox writer); this page reviews it
  // over the secret-gated internal API. The in-process demo store (seeded below) is only the
  // fallback when no webmail URL/secret is configured (local dev).
  if (quarantineSource() === 'local') await ensureSecuritySeeded();
  const { source, entries } = await listQuarantineEntries();
  const pending = entries.filter((e) => e.state === 'pending_review').length;

  return (
    <PageShell
      title="Quarantine"
      description={
        source === 'webmail'
          ? 'Review messages held by inbound security. Releasing re-delivers the retained message.'
          : 'Review messages held by inbound security (local demo store — no retained content).'
      }
      width="wide"
      actions={<Badge variant={pending > 0 ? 'destructive' : 'secondary'}>{pending} pending</Badge>}
    >
      <Card className="shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="size-5 text-muted-foreground" aria-hidden="true" />
            Held messages
          </CardTitle>
          <CardDescription>
            Risky / policy-matching mail held for reviewer release or denial.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <caption className="sr-only">Quarantined messages awaiting review</caption>
              <thead>
                <tr className="border-b border-border bg-secondary/50">
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Message
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Reason
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Review
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                      Quarantine is empty.
                    </td>
                  </tr>
                ) : (
                  entries.map((e) => {
                    const label = STATE_LABEL[e.state] ?? {
                      text: e.state,
                      variant: 'outline' as const,
                    };
                    return (
                      <tr key={e.id} className="border-t border-border align-top">
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-3">
                            <span
                              className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
                              aria-hidden="true"
                            >
                              <Mail className="size-4" />
                            </span>
                            <div className="min-w-0">
                              {e.subject ? (
                                <div className="font-medium break-words">{e.subject}</div>
                              ) : null}
                              {e.from ? (
                                <div className="text-xs text-muted-foreground break-all">
                                  From {e.from}
                                  {e.to?.length ? ` · to ${e.to.join(', ')}` : ''}
                                </div>
                              ) : null}
                              <div
                                className={
                                  e.subject || e.from
                                    ? 'text-xs text-muted-foreground/70 break-all'
                                    : 'font-medium break-all'
                                }
                              >
                                {e.messageId}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{e.reason}</td>
                        <td className="px-4 py-3">
                          <Badge variant={label.variant}>{label.text}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <QuarantineActions id={e.id} state={e.state} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </PageShell>
  );
}
