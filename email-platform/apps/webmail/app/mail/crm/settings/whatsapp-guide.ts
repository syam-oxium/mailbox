import type { WhatsAppCredentialKey } from '@email-platform/crm';

/**
 * The operator-facing setup guide for each WhatsApp credential: what it is, exactly where in
 * Meta's dashboards to find it, and whether the input should be masked. Rendered by the CRM
 * settings page inside each credential's expandable section.
 */
export interface CredentialGuide {
  label: string;
  /** Masked input + masked preview; the phone number id is an id, not a secret. */
  secret: boolean;
  description: string;
  steps: string[];
}

export const WHATSAPP_CREDENTIAL_GUIDE: Record<WhatsAppCredentialKey, CredentialGuide> = {
  phoneNumberId: {
    label: 'Phone number ID',
    secret: false,
    description: 'Meta’s numeric id for the business phone number that sends and receives.',
    steps: [
      'Go to developers.facebook.com/apps and open your app (create one with the WhatsApp product added if you haven’t yet).',
      'In the left sidebar open WhatsApp → API Setup.',
      'Under “Send and receive messages”, choose your business number in the “From” dropdown.',
      'Copy the “Phone number ID” shown directly beneath the number — it is a long digits-only id, not the phone number itself.',
    ],
  },
  accessToken: {
    label: 'Access token',
    secret: true,
    description:
      'Permanent system-user token that authorizes every send. The temporary token on the API Setup page expires after 24 hours — fine for a first test, wrong for production.',
    steps: [
      'Open business.facebook.com/settings (Meta Business Settings) and go to Users → System users.',
      'Create a system user with the Admin role (or open an existing one).',
      'Click “Add assets” → Apps → select your WhatsApp app → enable “Manage app”.',
      'Click “Generate new token”: pick the app, set expiration to “Never”, and tick the whatsapp_business_messaging and whatsapp_business_management permissions.',
      'Copy the token immediately — Meta shows it only once.',
    ],
  },
  appSecret: {
    label: 'App secret',
    secret: true,
    description:
      'Signs every webhook delivery. Inbound messages are rejected until this is set — it is how we know a delivery really came from Meta.',
    steps: [
      'Go to developers.facebook.com and open your app.',
      'In the left sidebar open App settings → Basic.',
      'Next to “App secret” click “Show” (Meta re-asks for your Facebook password).',
      'Copy the value.',
    ],
  },
  webhookVerifyToken: {
    label: 'Webhook verify token',
    secret: true,
    description:
      'Not issued by Meta — you invent it. Meta echoes it back during the webhook handshake, which only succeeds when both sides hold the same string.',
    steps: [
      'Generate any long random string — a password-manager generated password is perfect.',
      'Save it here first.',
      'Paste the same string into the “Verify token” field when you configure the webhook in the Meta dashboard (see the Webhook section below).',
    ],
  },
};
