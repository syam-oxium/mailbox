import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Progress,
} from '@email-platform/ui';
import { AlertTriangle, Building2, Database, HardDrive } from 'lucide-react';
import { formatBytes } from '@email-platform/drive';
import { PageShell } from '@app/components/page-shell';
import { platform } from '@app/lib/platform';
import { QuotaForm } from './quota-form';

export const dynamic = 'force-dynamic';

const GB = 1024 ** 3;

function pct(used: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, (used / total) * 100);
}

/**
 * Storage management (Drive): the dedicated pool of server disk (STORAGE_POOL_BYTES, default
 * 50 GB) divided between the organisations, live per-org usage, and the pinned-quota controls.
 * The "server disk" card reads the real volume via statfs — the reserve is the head-room uploads
 * can never eat into, so Drive cannot fill the server.
 */
export default async function StoragePage() {
  const overview = await platform.drive.storageOverview();
  const diskLow =
    overview.diskFreeBytes !== null && overview.diskFreeBytes < overview.diskReserveBytes * 2;

  return (
    <PageShell
      title="Storage"
      description={`A dedicated ${formatBytes(overview.poolBytes)} pool of server disk is divided between your organisations. Every organisation gets an equal share unless you pin a quota below.`}
    >
      <div className="space-y-8">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card className="shadow-card">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Database className="size-4 text-primary" aria-hidden="true" />
                Drive pool
              </CardTitle>
              <CardDescription>
                {formatBytes(overview.usedBytes)} of {formatBytes(overview.poolBytes)} used
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Progress
                value={pct(overview.usedBytes, overview.poolBytes)}
                className="h-2"
                aria-label="Pool used"
              />
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <HardDrive className="size-4 text-primary" aria-hidden="true" />
                Server disk
              </CardTitle>
              <CardDescription>
                {overview.diskFreeBytes === null
                  ? 'Free space unavailable on this host'
                  : `${formatBytes(overview.diskFreeBytes)} free on the data volume`}
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {diskLow ? (
                <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="size-4" aria-hidden="true" />
                  Low disk space — uploads stop {formatBytes(overview.diskReserveBytes)} before
                  full.
                </span>
              ) : (
                <>
                  Uploads always leave {formatBytes(overview.diskReserveBytes)} of head-room, so
                  Drive can never fill the server.
                </>
              )}
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="size-4 text-primary" aria-hidden="true" />
                Organisations
              </CardTitle>
              <CardDescription>
                {overview.orgs.length} sharing the pool ·{' '}
                {overview.orgs.reduce((sum, o) => sum + o.fileCount, 0)} files
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Users see their organisation&apos;s share as their Drive limit in webmail.
            </CardContent>
          </Card>
        </div>

        <section aria-labelledby="org-storage-heading" className="space-y-4">
          <h2 id="org-storage-heading" className="text-lg font-semibold">
            Per-organisation shares
          </h2>
          <ul className="space-y-4">
            {overview.orgs.map((org) => (
              <li key={org.id}>
                <Card className="shadow-card">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">{org.name}</CardTitle>
                      <Badge variant="secondary">
                        {org.overrideBytes === null
                          ? 'Equal split'
                          : `Pinned · ${formatBytes(org.overrideBytes)}`}
                      </Badge>
                    </div>
                    <CardDescription>
                      {formatBytes(org.usedBytes)} of {formatBytes(org.quotaBytes)} used ·{' '}
                      {org.fileCount} {org.fileCount === 1 ? 'file' : 'files'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Progress
                      value={pct(org.usedBytes, org.quotaBytes)}
                      className="h-2"
                      aria-label={`${org.name} storage used`}
                    />
                    <QuotaForm
                      orgId={org.id}
                      overrideGb={
                        org.overrideBytes === null
                          ? null
                          : Math.round((org.overrideBytes / GB) * 10) / 10
                      }
                    />
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </PageShell>
  );
}
