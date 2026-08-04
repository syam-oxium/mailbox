import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import { ArrowLeft, Building2, Files, MailPlus, PenLine, TriangleAlert } from 'lucide-react';
import type { OrganizationId } from '@email-platform/domain-core';
import {
  DEFAULT_ORGANIZATION_ID,
  DEFAULT_WELCOME_SUBJECT,
  DEFAULT_WELCOME_TEMPLATE,
  domainOrgId,
  SIGNATURE_TEMPLATE_VARIABLES,
} from '@email-platform/identity-directory';
import { PageShell } from '@app/components/page-shell';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { OrganisationForm } from '../organisation-form';
import { OrgDocuments } from '../org-documents';
import { SignatureTemplate } from '../signature-template';
import { WelcomeEmailForm } from '../welcome-email-form';
import { DeleteOrganisationForm } from '../delete-organisation-form';

export const dynamic = 'force-dynamic';

export default async function OrganisationSettingsPage({ params }: { params: { id: string } }) {
  const actor = getActor()!;
  const orgId = decodeURIComponent(params.id) as OrganizationId;
  const org = await platform.identity.service.getOrganization(orgId).catch(() => null);
  if (!org) notFound();

  // How many domains still point here — deletion stays blocked (and explained) until it's zero.
  const domainCount = (await platform.identity.service.listDomains(actor).catch(() => [])).filter(
    (d) => domainOrgId(d) === org.id,
  ).length;

  const label =
    org.name || (org.id === DEFAULT_ORGANIZATION_ID ? 'Default organisation' : 'New organisation');

  return (
    <PageShell
      title={label}
      description="This organisation's identity — name, website, signature template, and supporting documents."
    >
      <div className="space-y-8">
        <Link
          href="/organisation"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          All organisations
        </Link>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="size-5 text-muted-foreground" aria-hidden="true" />
              Organisation details
            </CardTitle>
            <CardDescription>
              These identify this organisation on outbound mail and internal surfaces.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OrganisationForm orgId={org.id} name={org.name} website={org.website} />
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PenLine className="size-5 text-muted-foreground" aria-hidden="true" />
              Company signature
            </CardTitle>
            <CardDescription>
              Author one signature template with {'{{variables}}'} — each user&rsquo;s details fill
              in automatically when their mail is sent.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SignatureTemplate
              orgId={org.id}
              name={org.name}
              website={org.website}
              signatureTemplate={org.signatureTemplate}
              variables={SIGNATURE_TEMPLATE_VARIABLES}
            />
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MailPlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Welcome email
            </CardTitle>
            <CardDescription>
              Sent automatically to every new user created under this organisation&rsquo;s domains.
              Customise the subject and body with {'{{variables}}'}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <WelcomeEmailForm
              orgId={org.id}
              welcomeEnabled={org.welcomeEnabled}
              welcomeSubject={org.welcomeSubject}
              welcomeTemplate={org.welcomeTemplate}
              defaultSubject={DEFAULT_WELCOME_SUBJECT}
              defaultTemplate={DEFAULT_WELCOME_TEMPLATE}
              variables={SIGNATURE_TEMPLATE_VARIABLES}
            />
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Files className="size-5 text-muted-foreground" aria-hidden="true" />
              Company documents
            </CardTitle>
            <CardDescription>
              Upload registration certificates, letterheads, or policies (up to 10 MB each).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OrgDocuments
              orgId={org.id}
              documents={org.documents.map((d) => ({
                id: d.id,
                filename: d.filename,
                sizeBytes: d.sizeBytes,
              }))}
            />
          </CardContent>
        </Card>

        {org.id !== DEFAULT_ORGANIZATION_ID && (
          <Card className="border-destructive/40 shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TriangleAlert className="size-5 text-destructive" aria-hidden="true" />
                Danger zone
              </CardTitle>
              <CardDescription>
                Remove this organisation from the deployment. The default organisation can never be
                deleted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DeleteOrganisationForm orgId={org.id} orgLabel={label} domainCount={domainCount} />
            </CardContent>
          </Card>
        )}
      </div>
    </PageShell>
  );
}
