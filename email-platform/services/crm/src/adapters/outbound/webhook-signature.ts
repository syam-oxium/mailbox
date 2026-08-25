import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Verify the HMAC-SHA256 signature Meta attaches to webhook POSTs.
 *
 * Meta signs the RAW request body with the app secret and sends the digest in
 * `x-hub-signature-256: sha256=<hex>`. Without this check anyone who learns the webhook URL can
 * POST fabricated inbound messages and delivery statuses into the CRM.
 *
 * Fails CLOSED when the secret is missing: an unset env var must reject every request, not wave
 * them through with a warning, or a forgotten variable leaves a fully spoofable endpoint.
 *
 * https://developers.facebook.com/docs/graph-api/webhooks/getting-started#verify-payloads
 */
export function verifyMetaWebhookSignature(args: {
  rawBody: string;
  signatureHeader: string | null;
  appSecret: string | undefined;
}): boolean {
  const { rawBody, signatureHeader, appSecret } = args;
  if (!appSecret) return false;
  if (!signatureHeader?.startsWith('sha256=')) return false;

  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  const received = Buffer.from(signatureHeader);
  const computed = Buffer.from(expected);
  // Length mismatch is itself a rejection — timingSafeEqual throws on unequal lengths.
  if (received.length !== computed.length) return false;
  return timingSafeEqual(received, computed);
}

/**
 * The GET handshake Meta performs when you save a webhook URL: it echoes `hub.challenge` back only
 * when the token matches. Constant-time compare — the verify token is a shared secret.
 */
export function verifyWebhookChallenge(args: {
  mode: string | null;
  token: string | null;
  expectedToken: string | undefined;
}): boolean {
  const { mode, token, expectedToken } = args;
  if (mode !== 'subscribe' || !token || !expectedToken) return false;
  const received = Buffer.from(token);
  const expected = Buffer.from(expectedToken);
  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}
