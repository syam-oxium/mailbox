export * from './domain/phone';
export * from './domain/contact';
export * from './domain/conversation';
export * from './domain/message';
export * from './domain/pipeline';
export * from './domain/webhook-payload';
export * from './application/contacts-service';
export * from './application/inbox-service';
export * from './application/pipeline-service';
export * from './application/crm-service';
export type { Clock, CrmRepo, EntityRepo, IdGenerator } from './ports/outbound/repositories';
export type {
  DownloadedMedia,
  MediaKind,
  MetaWhatsAppConfig,
  PhoneNumberInfo,
  ResolvedMedia,
  SendMediaArgs,
  SendResult,
  SendTemplateArgs,
  SendTextArgs,
  WhatsAppGateway,
} from './ports/outbound/whatsapp';
export { InMemoryCrmRepo, RandomIds, SystemClock } from './adapters/outbound/in-memory';
export { FileCrmRepo } from './adapters/outbound/file-store';
export { MetaWhatsAppGateway, UnconfiguredWhatsAppGateway } from './adapters/outbound/meta-gateway';
export {
  verifyMetaWebhookSignature,
  verifyWebhookChallenge,
} from './adapters/outbound/webhook-signature';
export {
  WHATSAPP_CREDENTIAL_ENV,
  WHATSAPP_CREDENTIAL_KEYS,
  isWhatsAppCredentialKey,
  parseSavedWhatsAppCredentials,
  validateWhatsAppCredential,
  type SavedWhatsAppCredentials,
  type WhatsAppCredentialKey,
} from './domain/whatsapp-settings';
export type { WhatsAppSettingsStore } from './ports/outbound/settings';
export {
  FileWhatsAppSettingsStore,
  InMemoryWhatsAppSettingsStore,
} from './adapters/outbound/settings-store';
export { DynamicWhatsAppGateway } from './adapters/outbound/dynamic-gateway';
export {
  WhatsAppConfig,
  type WhatsAppCredentialSource,
  type WhatsAppCredentialStatus,
} from './application/whatsapp-config';

import { CrmContactsService, type CrmDeps } from './application/contacts-service';
import { CrmInboxService } from './application/inbox-service';
import { CrmPipelineService } from './application/pipeline-service';
import { CrmService } from './application/crm-service';
import { WhatsAppConfig } from './application/whatsapp-config';
import { InMemoryCrmRepo, RandomIds, SystemClock } from './adapters/outbound/in-memory';
import { MetaWhatsAppGateway, UnconfiguredWhatsAppGateway } from './adapters/outbound/meta-gateway';
import { DynamicWhatsAppGateway } from './adapters/outbound/dynamic-gateway';
import { InMemoryWhatsAppSettingsStore } from './adapters/outbound/settings-store';
import type { WhatsAppSettingsStore } from './ports/outbound/settings';
import type { WhatsAppGateway } from './ports/outbound/whatsapp';

/**
 * The WhatsApp transport from env: the live Meta Cloud API client when both
 * `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` are set, else a gateway that reports
 * itself unconfigured so the module still renders (and says so) on a fresh install.
 */
export function whatsappGatewayFromEnv(env: Record<string, string | undefined>): WhatsAppGateway {
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (!phoneNumberId || !accessToken) return new UnconfiguredWhatsAppGateway();
  return new MetaWhatsAppGateway({
    phoneNumberId,
    accessToken,
    apiVersion: env.WHATSAPP_API_VERSION?.trim() || undefined,
    baseUrl: env.WHATSAPP_API_BASE_URL?.trim() || undefined,
  });
}

export interface CrmComposition extends CrmDeps {
  gateway: WhatsAppGateway;
  /** Where credentials saved in CRM settings live; in-memory unless overridden. */
  settings: WhatsAppSettingsStore;
  /** Environment the credential fallback reads from; production passes `process.env`. */
  env: Record<string, string | undefined>;
}

/**
 * In-memory defaults for tests and demo; production overrides `repo` with `FileCrmRepo`,
 * `settings` with `FileWhatsAppSettingsStore`, and passes `env: process.env`. Durable stores
 * MUST keep `RandomIds` — sequential ids restart at 1 on reboot and collide with persisted
 * records. The default gateway is dynamic: it re-resolves credentials (saved-in-settings first,
 * env fallback) on every call, so a credential saved through the UI works without a restart.
 */
export function createCrm(overrides: Partial<CrmComposition> = {}): {
  service: CrmService;
  deps: CrmComposition;
  whatsapp: WhatsAppConfig;
} {
  const settings = overrides.settings ?? new InMemoryWhatsAppSettingsStore();
  const env = overrides.env ?? {};
  const whatsapp = new WhatsAppConfig(settings, env);
  const deps: CrmComposition = {
    repo: overrides.repo ?? new InMemoryCrmRepo(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
    gateway: overrides.gateway ?? new DynamicWhatsAppGateway(() => whatsapp.gatewayConfig()),
    settings,
    env,
  };
  const contacts = new CrmContactsService(deps);
  const inbox = new CrmInboxService({ ...deps, contacts });
  const pipelines = new CrmPipelineService(deps);
  return {
    service: new CrmService(contacts, inbox, pipelines, deps.repo, deps.clock, deps.gateway),
    deps,
    whatsapp,
  };
}
