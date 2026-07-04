import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@email-platform/ui';
import { CheckCircle2, Clock, Globe, ShieldCheck } from 'lucide-react';
import type { CheckedDnsRecord, DnsProviderDetection } from '@email-platform/identity-directory';
import { PageShell } from '@app/components/page-shell';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { StartVerificationForm, CheckVerificationForm } from './domains-forms';
import { DnsRecordsTable } from './dns-records-table';
import { ProviderBadge } from './provider-badge';
import { AutoRecheck } from './auto-recheck';
import { CopyAllButton } from './copy-all-button';

export const dynamic = 'force-dynamic';

interface DomainView {
  domain: string;
  verified: boolean;
  records: CheckedDnsRecord[];
  verifiedCount: number;
  detection: DnsProviderDetection | null;
}

export default async function DomainsPage() {
  const actor = getActor()!;
  const domains = await platform.identity.service.listDomains(actor).catch(() => []);

  // Live-check every domain's full record set (MX/SPF/DKIM/DMARC + ownership) against real DNS,
  // and detect who manages the domain's DNS (NS fleet + Domain Connect discovery) in parallel.
  // Both are best-effort live lookups — either one failing must never take the page down.
  const views: DomainView[] = await Promise.all(
    domains.map(async (d): Promise<DomainView> => {
      const [checked, detection] = await Promise.all([
        platform.identity.service.checkDnsRecords(actor, d.domain).catch(() => null),
        platform.identity.service.detectDnsProvider(actor, d.domain).catch(() => null),
      ]);
      return checked
        ? {
            domain: d.domain,
            verified: checked.registration.status === 'verified',
            records: checked.records,
            verifiedCount: checked.records.filter((r) => r.status === 'verified').length,
            detection,
          }
        : {
            domain: d.domain,
            verified: d.status === 'verified',
            records: [],
            verifiedCount: 0,
            detection,
          };
    }),
  );

  return (
    <PageShell
      title="Domains"
      description="Add a domain, publish the DNS records we issue, and we verify deliverability (MX, SPF, DKIM, DMARC)."
    >
      <div className="space-y-8">
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
              Add a domain
            </CardTitle>
            <CardDescription>
              We generate the ownership token and a per-domain DKIM key; publish the records below
              to route and authenticate this domain&apos;s mail.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <StartVerificationForm />
          </CardContent>
        </Card>

        <section aria-labelledby="domains-heading" className="space-y-4">
          <h2 id="domains-heading" className="text-lg font-semibold">
            Registered domains
          </h2>
          {views.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-muted-foreground">
              No domains added yet.
            </div>
          ) : (
            <ul className="space-y-4">
              {views.map((v) => (
                <li key={v.domain}>
                  <Card className="shadow-card">
                    <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                          <Globe className="size-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <CardTitle asChild className="text-base">
                            <h3>{v.domain}</h3>
                          </CardTitle>
                          <CardDescription>
                            {v.records.length > 0
                              ? `${v.verifiedCount}/${v.records.length} records verified`
                              : 'DNS lookup unavailable'}
                          </CardDescription>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <Badge variant={v.verified ? 'success' : 'outline'} className="gap-1">
                          {v.verified ? (
                            <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          ) : (
                            <Clock className="size-3.5" aria-hidden="true" />
                          )}
                          {v.verified ? 'Verified' : 'Pending'}
                        </Badge>
                        <CheckVerificationForm domain={v.domain} />
                      </div>
                    </CardHeader>
                    {(v.detection?.provider || v.records.length > 0 || !v.verified) && (
                      <CardContent className="space-y-4">
                        <ProviderBadge detection={v.detection} domain={v.domain} />
                        {v.records.length > 0 && (
                          <div className="space-y-2">
                            <div className="flex justify-end">
                              <CopyAllButton records={v.records} />
                            </div>
                            <DnsRecordsTable records={v.records} />
                          </div>
                        )}
                        <AutoRecheck verified={v.verified} />
                      </CardContent>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </PageShell>
  );
}
