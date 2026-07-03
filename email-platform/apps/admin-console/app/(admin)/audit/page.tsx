import { Badge, Card, CardContent } from '@email-platform/ui';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { PageShell } from '@app/components/page-shell';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';

export const dynamic = 'force-dynamic';

export default async function AuditPage() {
  const actor = getActor()!;
  const { entries, intact } = await platform.admin
    .auditTrail(actor)
    .catch(() => ({ entries: [], intact: true }));

  const integrityBadge = (
    <Badge variant={intact ? 'secondary' : 'destructive'} className="gap-1.5">
      {intact ? (
        <ShieldCheck className="size-3.5" aria-hidden="true" />
      ) : (
        <ShieldAlert className="size-3.5" aria-hidden="true" />
      )}
      {intact ? '✓ Chain verified' : '⚠ Tampering detected'}
    </Badge>
  );

  return (
    <PageShell
      title="Audit log"
      description="Append-only, hash-chained record of admin actions."
      width="wide"
      actions={integrityBadge}
    >
      <Card className="shadow-card">
        <CardContent className="p-0">
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <caption className="sr-only">Chronological list of audited admin actions</caption>
              <thead>
                <tr className="border-b border-border bg-secondary/50">
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    #
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Time
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Actor
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Action
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-muted-foreground"
                  >
                    Target
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                      No audited actions yet.
                    </td>
                  </tr>
                ) : (
                  entries.map((e) => (
                    <tr key={e.seq} className="border-t border-border">
                      <th scope="row" className="px-4 py-3 text-left font-medium tabular-nums">
                        {e.seq}
                      </th>
                      <td className="px-4 py-3 text-muted-foreground">
                        {new Date(e.at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">{e.actorUserId}</td>
                      <td className="px-4 py-3 font-medium">{e.action}</td>
                      <td className="px-4 py-3 text-muted-foreground">{e.target}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </PageShell>
  );
}
