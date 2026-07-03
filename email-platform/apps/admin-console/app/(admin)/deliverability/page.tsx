import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@email-platform/ui';
import { Send, GaugeCircle, ListX } from 'lucide-react';
import { PageShell } from '@app/components/page-shell';
import { platform, ensureSecuritySeeded } from '@app/lib/platform';

export const dynamic = 'force-dynamic';

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

export default async function DeliverabilityPage() {
  await ensureSecuritySeeded();
  const views = platform.deliverability.views();
  const release = platform.deliverability.releaseStatus();
  const sending = platform.reputation.sendingStatus();
  const posture = platform.reputation.posture();

  const releaseBadge = (
    <Badge variant={release.blocked ? 'destructive' : 'secondary'}>
      {release.blocked ? `⚠ Release blocked: ${release.failing.join(', ')}` : '✓ Compliance OK'}
    </Badge>
  );

  return (
    <PageShell
      title="Deliverability"
      description="DMARC + MTA telemetry, spam guardrails, and compliance per stream."
      width="wide"
      actions={releaseBadge}
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="shadow-card">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardDescription>Sending status</CardDescription>
              <Send className="size-4 text-muted-foreground" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold">
                {sending.status === 'sending' ? '✓ Sending' : `⚠ Paused`}
              </p>
              {sending.reason && (
                <p className="mt-1 text-sm text-muted-foreground">{sending.reason}</p>
              )}
            </CardContent>
          </Card>
          <Card className="shadow-card">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardDescription>Posture</CardDescription>
              <GaugeCircle className="size-4 text-muted-foreground" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold capitalize">
                {posture.decision
                  ? `${posture.decision.openness} / ${posture.decision.egress}`
                  : 'Unset'}
              </p>
            </CardContent>
          </Card>
          <Card className="shadow-card">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardDescription>Suppression list</CardDescription>
              <ListX className="size-4 text-muted-foreground" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold tabular-nums">
                {platform.deliverability.suppression.all().length}
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="text-base">Per-stream metrics</CardTitle>
            <CardDescription>Delivery, spam rate, authentication, and compliance.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <table className="w-full text-sm">
                <caption className="sr-only">Per-stream deliverability metrics</caption>
                <thead>
                  <tr className="border-b border-border bg-secondary/50">
                    <th
                      scope="col"
                      className="px-4 py-3 text-left font-semibold text-muted-foreground"
                    >
                      Stream
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right font-semibold text-muted-foreground"
                    >
                      Delivery
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-left font-semibold text-muted-foreground"
                    >
                      Spam rate
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right font-semibold text-muted-foreground"
                    >
                      Auth pass
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-left font-semibold text-muted-foreground"
                    >
                      Compliance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {views.map((v) => (
                    <tr key={v.stream} className="border-t border-border">
                      <td className="px-4 py-3 font-medium capitalize">{v.stream}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{pct(v.deliveryRate)}</td>
                      <td className="px-4 py-3">
                        <span className="tabular-nums">{pct(v.spamRate)}</span>{' '}
                        <Badge
                          variant={
                            v.spamWithinTarget
                              ? 'secondary'
                              : v.spamWithinLimit
                                ? 'outline'
                                : 'destructive'
                          }
                        >
                          {v.spamWithinTarget
                            ? 'on target'
                            : v.spamWithinLimit
                              ? 'within limit'
                              : 'over limit'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{pct(v.authPassRate)}</td>
                      <td className="px-4 py-3">
                        <Badge variant={v.compliancePass ? 'secondary' : 'destructive'}>
                          {v.compliancePass ? '✓ Pass' : '⚠ Fail'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </PageShell>
  );
}
