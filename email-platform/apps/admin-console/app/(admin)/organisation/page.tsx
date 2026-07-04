import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import { Building2, Files, PenLine } from 'lucide-react';
import { SIGNATURE_TEMPLATE_VARIABLES } from '@email-platform/identity-directory';
import { PageShell } from '@app/components/page-shell';
import { platform } from '@app/lib/platform';
import { OrganisationForm } from './organisation-form';
import { OrgDocuments } from './org-documents';
import { SignatureTemplate } from './signature-template';

export const dynamic = 'force-dynamic';

export default async function OrganisationPage() {
  const profile = await platform.identity.service.getOrganization();

  return (
    <PageShell
      title="Organisation"
      description="Your company identity — name, website, and supporting documents shared across the platform."
    >
      <div className="space-y-8">
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="size-5 text-muted-foreground" aria-hidden="true" />
              Organisation details
            </CardTitle>
            <CardDescription>
              These identify your company on outbound mail and internal surfaces.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OrganisationForm name={profile.name} website={profile.website} />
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
              name={profile.name}
              website={profile.website}
              signatureTemplate={profile.signatureTemplate}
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
              documents={profile.documents.map((d) => ({
                id: d.id,
                filename: d.filename,
                sizeBytes: d.sizeBytes,
              }))}
            />
          </CardContent>
        </Card>
      </div>
    </PageShell>
  );
}
