import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import { SlidersHorizontal } from 'lucide-react';
import { PageShell } from '@app/components/page-shell';
import { platform } from '@app/lib/platform';
import { PolicyForm } from './policy-form';

export const dynamic = 'force-dynamic';

export default async function PolicyPage() {
  const policy = await platform.admin.getPolicy();

  return (
    <PageShell title="Mail policy" description="Organization-wide outbound + inbound mail policy.">
      <Card className="max-w-2xl shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="size-4 text-primary" aria-hidden="true" />
            Policy settings
          </CardTitle>
          <CardDescription>
            Attachment cap: {(policy.attachmentMaxBytes / (1024 * 1024)).toFixed(0)} MB · Blocked
            types: {policy.blockedAttachmentExtensions.join(', ')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PolicyForm
            sendingMode={policy.sendingMode}
            dmarcRejectEnforced={policy.dmarcRejectEnforced}
            externalBannerEnabled={policy.externalBannerEnabled}
          />
        </CardContent>
      </Card>
    </PageShell>
  );
}
