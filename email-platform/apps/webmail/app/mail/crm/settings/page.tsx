import { platform } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { ConnectionPanel } from '../components/connection-panel';

export const dynamic = 'force-dynamic';

/** Whether an env var is set — never its value; access tokens must not reach the browser. */
function isSet(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

/**
 * CRM settings: the WhatsApp Cloud API connection. Credentials are configured as environment
 * variables (same as every other platform secret), so this page reports what is present and lets an
 * operator round-trip the connection — it never displays or accepts a token.
 */
export default async function CrmSettingsPage() {
  const webhookPath = '/api/crm/whatsapp/webhook';

  return (
    <PageShell
      title="CRM settings"
      description="Connect your Meta WhatsApp Business number."
      width="wide"
    >
      <ConnectionPanel
        connected={platform.crm.whatsappConnected}
        webhookPath={webhookPath}
        credentials={[
          {
            name: 'WHATSAPP_PHONE_NUMBER_ID',
            set: isSet('WHATSAPP_PHONE_NUMBER_ID'),
            description: 'Meta’s id for the business phone number that sends and receives.',
          },
          {
            name: 'WHATSAPP_ACCESS_TOKEN',
            set: isSet('WHATSAPP_ACCESS_TOKEN'),
            description: 'Permanent system-user access token with whatsapp_business_messaging.',
          },
          {
            name: 'WHATSAPP_APP_SECRET',
            set: isSet('WHATSAPP_APP_SECRET'),
            description:
              'App secret used to verify the webhook signature. Inbound messages are rejected without it.',
          },
          {
            name: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
            set: isSet('WHATSAPP_WEBHOOK_VERIFY_TOKEN'),
            description: 'The token you enter in Meta when saving the webhook URL.',
          },
        ]}
      />
    </PageShell>
  );
}
