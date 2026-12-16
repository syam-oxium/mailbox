import {
  WHATSAPP_CREDENTIAL_ENV,
  WHATSAPP_CREDENTIAL_KEYS,
  validateWhatsAppCredential,
  type SavedWhatsAppCredentials,
  type WhatsAppCredentialKey,
} from '../domain/whatsapp-settings';
import type { WhatsAppSettingsStore } from '../ports/outbound/settings';
import type { MetaWhatsAppConfig } from '../ports/outbound/whatsapp';

/** Where the effective value of one credential comes from. */
export type WhatsAppCredentialSource = 'saved' | 'env' | null;

/** What the settings page may see: presence + provenance, never a secret value. */
export interface WhatsAppCredentialStatus {
  key: WhatsAppCredentialKey;
  envVar: string;
  source: WhatsAppCredentialSource;
  /**
   * Safe display hint: the full value for the phone number id (an id, not a secret) and a
   * last-4 mask for everything else; null when unset.
   */
  preview: string | null;
}

/**
 * SYS-CRM-004 — resolves the effective WhatsApp credentials from the two sources: values saved
 * in CRM settings win, environment variables are the fallback. All reads resolve at CALL time,
 * so a credential saved through the UI takes effect on the next send/webhook without a restart.
 */
export class WhatsAppConfig {
  private updates: Promise<void> = Promise.resolve();

  constructor(
    private readonly store: WhatsAppSettingsStore,
    private readonly env: Record<string, string | undefined>,
  ) {}

  /** The effective value of one credential and where it came from; null when set nowhere. */
  value(key: WhatsAppCredentialKey): { value: string; source: 'saved' | 'env' } | null {
    const saved = this.store.load()[key]?.trim();
    if (saved) return { value: saved, source: 'saved' };
    const env = this.env[WHATSAPP_CREDENTIAL_ENV[key]]?.trim();
    if (env) return { value: env, source: 'env' };
    return null;
  }

  /** Presence + provenance of every credential, for the settings page. Values never leave here. */
  status(): WhatsAppCredentialStatus[] {
    return WHATSAPP_CREDENTIAL_KEYS.map((key) => {
      const resolved = this.value(key);
      return {
        key,
        envVar: WHATSAPP_CREDENTIAL_ENV[key],
        source: resolved?.source ?? null,
        preview: resolved ? preview(key, resolved.value) : null,
      };
    });
  }

  /** Validates and saves one credential; it takes effect on the next use, no restart needed. */
  async save(key: WhatsAppCredentialKey, raw: string): Promise<void> {
    const value = validateWhatsAppCredential(key, raw);
    await this.update((saved) => ({ ...saved, [key]: value }));
  }

  /** Removes one saved credential, falling back to its environment variable (if set). */
  async clear(key: WhatsAppCredentialKey): Promise<void> {
    await this.update(({ [key]: _removed, ...rest }) => rest);
  }

  /** Runs read-modify-write one at a time, so concurrent saves cannot drop each other's value. */
  private update(
    change: (saved: SavedWhatsAppCredentials) => SavedWhatsAppCredentials,
  ): Promise<void> {
    const run = this.updates.then(() => this.store.save(change(this.store.load())));
    this.updates = run.catch(() => undefined);
    return run;
  }

  /** Effective app secret for webhook signature verification. */
  appSecret(): string | undefined {
    return this.value('appSecret')?.value;
  }

  /** Effective verify token for Meta's webhook subscribe handshake. */
  webhookVerifyToken(): string | undefined {
    return this.value('webhookVerifyToken')?.value;
  }

  /**
   * Send-capable gateway config, or null while either half is missing. Graph API version and
   * base URL stay env-only — they are deploy concerns, not credentials.
   */
  gatewayConfig(): MetaWhatsAppConfig | null {
    const phoneNumberId = this.value('phoneNumberId')?.value;
    const accessToken = this.value('accessToken')?.value;
    if (!phoneNumberId || !accessToken) return null;
    return {
      phoneNumberId,
      accessToken,
      apiVersion: this.env.WHATSAPP_API_VERSION?.trim() || undefined,
      baseUrl: this.env.WHATSAPP_API_BASE_URL?.trim() || undefined,
    };
  }
}

function preview(key: WhatsAppCredentialKey, value: string): string {
  if (key === 'phoneNumberId') return value;
  return value.length >= 8 ? `••••${value.slice(-4)}` : '••••••••';
}
