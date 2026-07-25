import Link from 'next/link';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@email-platform/ui';
import { Building2, ChevronRight, Plus } from 'lucide-react';
import { DEFAULT_ORGANIZATION_ID, domainOrgId } from '@email-platform/identity-directory';
import { PageShell } from '@app/components/page-shell';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { CreateOrganisationForm } from './create-organisation-form';

export const dynamic = 'force-dynamic';

/** Human label for an organisation that may not have a name yet. */
function orgLabel(org: { id: string; name: string }): string {
  if (org.name) return org.name;
  return org.id === DEFAULT_ORGANIZATION_ID ? 'Default organisation' : 'Unnamed organisation';
}

export default async function OrganisationsPage() {
  const actor = getActor()!;
  const [organisations, domains] = await Promise.all([
    platform.identity.service.listOrganizations(),
    // Domain counts are decoration here — a DNS-store hiccup must never take the page down.
    platform.identity.service.listDomains(actor).catch(() => []),
  ]);

  return (
    <PageShell
      title="Organisations"
      description="Each organisation has its own identity — name, website, signature template, and documents. Assign domains to an organisation on the Domains page."
    >
      <div className="space-y-8">
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Plus className="size-4 text-primary" aria-hidden="true" />
              New organisation
            </CardTitle>
            <CardDescription>
              Create another organisation on this deployment, then configure its profile and assign
              its domains.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateOrganisationForm />
          </CardContent>
        </Card>

        <section aria-labelledby="organisations-heading" className="space-y-4">
          <h2 id="organisations-heading" className="text-lg font-semibold">
            Your organisations
          </h2>
          <ul className="space-y-4">
            {organisations.map((org) => {
              const domainCount = domains.filter((d) => domainOrgId(d) === org.id).length;
              return (
                <li key={org.id}>
                  <Link
                    href={`/organisation/${org.id}`}
                    className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Card className="shadow-card transition-colors hover:bg-accent/40">
                      <CardHeader className="flex flex-row items-center justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                            <Building2 className="size-5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <CardTitle asChild className="truncate text-base">
                              <h3>{orgLabel(org)}</h3>
                            </CardTitle>
                            <CardDescription className="truncate">
                              {[
                                org.website || null,
                                `${domainCount} ${domainCount === 1 ? 'domain' : 'domains'}`,
                                `${org.documents.length} ${org.documents.length === 1 ? 'document' : 'documents'}`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </CardDescription>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          {org.id === DEFAULT_ORGANIZATION_ID && (
                            <Badge variant="outline">Default</Badge>
                          )}
                          <ChevronRight
                            className="size-4 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </div>
                      </CardHeader>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </PageShell>
  );
}
