import {
  Badge,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@email-platform/ui';
import { Archive, CalendarClock, Gavel, Search } from 'lucide-react';
import { PageShell } from '@app/components/page-shell';
import { platform, ensureSecuritySeeded } from '@app/lib/platform';

export const dynamic = 'force-dynamic';

export default async function CompliancePage() {
  await ensureSecuritySeeded();

  // A small live snapshot of the journal so the surface is never empty.
  const journaled = await platform.compliance.search({}).catch(() => []);

  return (
    <PageShell
      title="Compliance & archival"
      description="Retention, journaling, legal holds, and eDiscovery."
    >
      <ul className="grid gap-4 sm:grid-cols-2">
        <li>
          <Card className="h-full shadow-card">
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                  <Archive className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>Archival service</CardTitle>
                </div>
              </div>
              <Badge variant="secondary">✓ Active</Badge>
            </CardHeader>
            <CardContent>
              <CardDescription>
                Complete-capture journaling records every message immutably (SYS-CMP-001/003).
              </CardDescription>
            </CardContent>
          </Card>
        </li>

        <li>
          <Card className="h-full shadow-card">
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                  <CalendarClock className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>Retention</CardTitle>
                </div>
              </div>
              <Badge variant="secondary">Longest-rule wins</Badge>
            </CardHeader>
            <CardContent>
              <CardDescription>
                Per data-class rules; the longest applicable obligation governs purge (SYS-CMP-002).
              </CardDescription>
            </CardContent>
          </Card>
        </li>

        <li>
          <Card className="h-full shadow-card">
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                  <Gavel className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>Legal holds</CardTitle>
                </div>
              </div>
              <Badge variant="secondary">eDiscovery ready</Badge>
            </CardHeader>
            <CardContent>
              <CardDescription>
                Holds preserve matching records beyond retention; search + export verified
                (SYS-CMP-004).
              </CardDescription>
            </CardContent>
          </Card>
        </li>

        <li>
          <Card className="h-full shadow-card">
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                  <Search className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>Journaled records</CardTitle>
                </div>
              </div>
              <Badge variant="outline">{journaled.length}</Badge>
            </CardHeader>
            <CardContent>
              <CardDescription>
                Captured messages currently in the archive (this in-memory profile).
              </CardDescription>
            </CardContent>
          </Card>
        </li>
      </ul>
    </PageShell>
  );
}
