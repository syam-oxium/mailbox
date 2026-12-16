/**
 * SYS-CRM-004 — WhatsApp Cloud API credentials saved from the CRM settings page.
 *
 * Credentials have two sources: values an admin saves in the settings UI (durable, per
 * deployment) and the classic environment variables. A saved value wins over its env var —
 * the UI is the interactive configuration surface, and a value typed there must take effect
 * without shell access — while env stays as the fallback for automated deploys.
 */

export const WHATSAPP_CREDENTIAL_KEYS = [
  'phoneNumberId',
  'accessToken',
  'appSecret',
  'webhookVerifyToken',
] as const;

export type WhatsAppCredentialKey = (typeof WHATSAPP_CREDENTIAL_KEYS)[number];

/** The environment variable each credential falls back to when nothing is saved in settings. */
export const WHATSAPP_CREDENTIAL_ENV: Record<WhatsAppCredentialKey, string> = {
  phoneNumberId: 'WHATSAPP_PHONE_NUMBER_ID',
  accessToken: 'WHATSAPP_ACCESS_TOKEN',
  appSecret: 'WHATSAPP_APP_SECRET',
  webhookVerifyToken: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
};

/** Credentials saved via the settings UI. An absent key means "not saved" (env fallback applies). */
export type SavedWhatsAppCredentials = Partial<Record<WhatsAppCredentialKey, string>>;

export function isWhatsAppCredentialKey(value: string): value is WhatsAppCredentialKey {
  return (WHATSAPP_CREDENTIAL_KEYS as readonly string[]).includes(value);
}

/** Generous ceiling — Meta system-user tokens run a few hundred characters. */
const MAX_VALUE_LENGTH = 512;

/**
 * Validates one credential value as typed by an admin and returns it trimmed. Throws with a
 * message safe to show in the settings form. Never echo the value itself back — a rejected
 * token is still a token.
 */
export function validateWhatsAppCredential(key: WhatsAppCredentialKey, raw: string): string {
  const value = raw.trim();
  if (!value) throw new Error('Enter a value before saving.');
  if (value.length > MAX_VALUE_LENGTH) {
    throw new Error(
      `That looks too long — credentials are at most ${MAX_VALUE_LENGTH} characters.`,
    );
  }
  if (/\s/.test(value)) {
    throw new Error(
      'Credentials cannot contain spaces — check for a stray line break when pasting.',
    );
  }
  if (key === 'phoneNumberId' && !/^\d+$/.test(value)) {
    throw new Error(
      'The phone number id is Meta’s numeric id (digits only) — not the phone number itself.',
    );
  }
  return value;
}

/**
 * Hydrates a stored blob back into saved credentials, dropping unknown keys and non-string
 * values so a hand-edited or corrupted file degrades to "not saved" instead of crashing.
 */
export function parseSavedWhatsAppCredentials(raw: unknown): SavedWhatsAppCredentials {
  if (typeof raw !== 'object' || raw === null) return {};
  const record = raw as Record<string, unknown>;
  const out: SavedWhatsAppCredentials = {};
  for (const key of WHATSAPP_CREDENTIAL_KEYS) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) out[key] = value.trim();
  }
  return out;
}
