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
export {
  MetaWhatsAppGateway,
  UnconfiguredWhatsAppGateway,
  type MetaWhatsAppConfig,
} from './adapters/outbound/meta-gateway';
export {
  verifyMetaWebhookSignature,
  verifyWebhookChallenge,
} from './adapters/outbound/webhook-signature';

import { CrmContactsService, type CrmDeps } from './application/contacts-service';
import { CrmInboxService } from './application/inbox-service';
import { CrmPipelineService } from './application/pipeline-service';
import { CrmService } from './application/crm-service';
import { InMemoryCrmRepo, RandomIds, SystemClock } from './adapters/outbound/in-memory';
import { MetaWhatsAppGateway, UnconfiguredWhatsAppGateway } from './adapters/outbound/meta-gateway';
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
}

/**
 * In-memory + unconfigured-gateway defaults for tests and demo; production overrides `repo` with
 * `FileCrmRepo` and `gateway` with `whatsappGatewayFromEnv(process.env)`. Durable stores MUST keep
 * `RandomIds` — sequential ids restart at 1 on reboot and collide with persisted records.
 */
export function createCrm(overrides: Partial<CrmComposition> = {}): {
  service: CrmService;
  deps: CrmComposition;
} {
  const deps: CrmComposition = {
    repo: overrides.repo ?? new InMemoryCrmRepo(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
    gateway: overrides.gateway ?? new UnconfiguredWhatsAppGateway(),
  };
  const contacts = new CrmContactsService(deps);
  const inbox = new CrmInboxService({ ...deps, contacts });
  const pipelines = new CrmPipelineService(deps);
  return {
    service: new CrmService(contacts, inbox, pipelines, deps.repo, deps.clock, deps.gateway),
    deps,
  };
}
