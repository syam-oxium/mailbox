import {
  parseWebhookPayload,
  verifyMetaWebhookSignature,
  verifyWebhookChallenge,
} from '@email-platform/crm';
import { platform } from '@app/lib/platform';

export const dynamic = 'force-dynamic';

/**
 * Meta's webhook handshake. Saving the callback URL in the Meta dashboard triggers a GET that must
 * echo `hub.challenge` back verbatim — but only when the verify token matches ours.
 */
export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const challenge = searchParams.get('hub.challenge');
  const ok = verifyWebhookChallenge({
    mode: searchParams.get('hub.mode'),
    token: searchParams.get('hub.verify_token'),
    // Effective token: saved in CRM settings first, WHATSAPP_WEBHOOK_VERIFY_TOKEN as fallback.
    expectedToken: platform.crmWhatsApp.webhookVerifyToken(),
  });
  if (!ok || !challenge) return new Response('forbidden', { status: 403 });
  return new Response(challenge, { headers: { 'content-type': 'text/plain' } });
}

/**
 * Inbound WhatsApp deliveries: customer messages and delivery-status updates for what we sent.
 *
 * Two rules govern the responses here. Meta signs the RAW body, so it is read as text and verified
 * before anything is parsed — an unsigned request is someone else fabricating conversations. And
 * once the signature checks out the endpoint answers 200 even if a single event fails to store:
 * Meta retries a non-2xx for every event in the batch and eventually backs the subscription off,
 * so a poison event must not stop the rest of the traffic.
 */
export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();

  const signed = verifyMetaWebhookSignature({
    rawBody,
    signatureHeader: request.headers.get('x-hub-signature-256'),
    // Effective secret: saved in CRM settings first, WHATSAPP_APP_SECRET as fallback.
    appSecret: platform.crmWhatsApp.appSecret(),
  });
  if (!signed) return new Response('invalid signature', { status: 401 });

  let events;
  try {
    events = parseWebhookPayload(JSON.parse(rawBody));
  } catch {
    // A signed body that is not JSON is Meta changing shape on us, not an attacker — take the 200
    // and log rather than making them retry something that will never parse.
    console.error('[crm-webhook] signed payload was not valid JSON');
    return new Response('ok');
  }
  if (events.length === 0) return new Response('ok');

  try {
    const result = await platform.crm.inbox.receiveEvents(events);
    console.info(
      `[crm-webhook] stored=${result.messagesStored} duplicates=${result.duplicatesSkipped} ` +
        `statuses=${result.statusesApplied} contacts=${result.contactsCreated}`,
    );
  } catch (error: unknown) {
    console.error('[crm-webhook] failed to ingest events', error);
  }
  return new Response('ok');
}
