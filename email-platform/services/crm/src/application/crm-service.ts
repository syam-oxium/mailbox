/**
 * SYS-CRM-001/002/003 — the module facade. One object webmail hangs off its composition root, with
 * the three use-case groups underneath and the cross-cutting dashboard read on top.
 */

import { pipelineValueMinor } from '../domain/pipeline';
import type { Clock, CrmRepo } from '../ports/outbound/repositories';
import type { DownloadedMedia, PhoneNumberInfo, WhatsAppGateway } from '../ports/outbound/whatsapp';
import type { CrmContactsService } from './contacts-service';
import type { CrmInboxService } from './inbox-service';
import type { CrmPipelineService } from './pipeline-service';

/** Headline numbers for the CRM overview. */
export interface CrmOverview {
  openConversations: number;
  unassignedConversations: number;
  unreadMessages: number;
  contacts: number;
  openDeals: number;
  /** Minor units, summed across pipelines (mixed currencies are shown per-pipeline in the UI). */
  openPipelineValueMinor: number;
  messagesLast7Days: number;
  whatsappConnected: boolean;
}

export class CrmService {
  constructor(
    readonly contacts: CrmContactsService,
    readonly inbox: CrmInboxService,
    readonly pipelines: CrmPipelineService,
    private readonly repo: CrmRepo,
    private readonly clock: Clock,
    private readonly gateway: WhatsAppGateway,
  ) {}

  /** True once Meta credentials are configured; drives the "connect WhatsApp" prompts. */
  get whatsappConnected(): boolean {
    return this.gateway.configured;
  }

  /** Round-trips the configured number to Meta. The connection check in CRM settings. */
  verifyConnection(): Promise<PhoneNumberInfo> {
    return this.gateway.verifyNumber();
  }

  /**
   * Stream inbound media by Meta id: resolve the short-lived CDN URL, then fetch the bytes. Both
   * legs need the access token, which is why this never becomes a redirect the browser follows.
   */
  async fetchMedia(mediaId: string): Promise<DownloadedMedia> {
    const resolved = await this.gateway.resolveMedia(mediaId);
    return this.gateway.downloadMedia(resolved.url);
  }

  async overview(): Promise<CrmOverview> {
    const [conversations, contacts, deals, messages] = await Promise.all([
      this.repo.conversations.list(),
      this.repo.contacts.list(),
      this.repo.deals.list(),
      this.repo.messages.list(),
    ]);
    const live = conversations.filter((c) => c.status !== 'closed');
    const weekAgo = new Date(this.clock.now().getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    return {
      openConversations: live.length,
      unassignedConversations: live.filter((c) => !c.assignedAgentId).length,
      unreadMessages: conversations.reduce((sum, c) => sum + c.unreadCount, 0),
      contacts: contacts.length,
      openDeals: deals.filter((d) => d.status === 'open').length,
      openPipelineValueMinor: pipelineValueMinor(deals),
      messagesLast7Days: messages.filter((m) => m.createdAt >= weekAgo).length,
      whatsappConnected: this.gateway.configured,
    };
  }
}
