import type { SavedWhatsAppCredentials } from '../../domain/whatsapp-settings';

/**
 * SYS-CRM-004 — durable home for credentials saved from the CRM settings page.
 *
 * `load()` is deliberately synchronous: the gateway's `configured` flag is read in render
 * paths that cannot await, and the store behind it is one tiny JSON object (mtime-cached on
 * the file adapter). Writes stay async so durable stores can write atomically.
 */
export interface WhatsAppSettingsStore {
  load(): SavedWhatsAppCredentials;
  save(next: SavedWhatsAppCredentials): Promise<void>;
}
