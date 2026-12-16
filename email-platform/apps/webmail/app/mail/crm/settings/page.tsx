import { headers } from 'next/headers';
import { can } from '@email-platform/authn';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { externalOriginFromHeaders } from '@app/lib/request-origin';
import { PageShell } from '@app/components/page-shell';
import { ConnectionPanel } from '../components/connection-panel';
import { WHATSAPP_CREDENTIAL_GUIDE } from './whatsapp-guide';

export const dynamic = 'force-dynamic';

/**
 * CRM settings: the WhatsApp Cloud API connection. Each credential is configurable right here —
 * an expandable section with where-to-find-it steps and a save field (admin-only; saved values
 * apply immediately). WHATSAPP_* environment variables remain the fallback for automated
 * deploys. The page only ever receives presence + a masked hint — never a secret value.
 */
export default async function CrmSettingsPage() {
  const actor = getActor();
  const canManage = actor ? can(actor.roles, 'crm.settings.manage') : false;
  const webhookUrl = `${externalOriginFromHeaders(headers())}/api/crm/whatsapp/webhook`;

  const credentials = platform.crmWhatsApp.status().map((status) => {
    const guide = WHATSAPP_CREDENTIAL_GUIDE[status.key];
    return {
      key: status.key,
      envVar: status.envVar,
      source: status.source,
      preview: status.preview,
      label: guide.label,
      secret: guide.secret,
      description: guide.description,
      steps: guide.steps,
    };
  });

  return (
    <PageShell
      title="CRM settings"
      description="Connect your Meta WhatsApp Business number."
      width="wide"
    >
      <ConnectionPanel
        connected={platform.crm.whatsappConnected}
        canManage={canManage}
        webhookUrl={webhookUrl}
        credentials={credentials}
      />
    </PageShell>
  );
}
