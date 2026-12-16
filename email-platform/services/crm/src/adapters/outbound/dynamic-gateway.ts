import type {
  DownloadedMedia,
  MetaWhatsAppConfig,
  PhoneNumberInfo,
  ResolvedMedia,
  SendMediaArgs,
  SendResult,
  SendTemplateArgs,
  SendTextArgs,
  WhatsAppGateway,
} from '../../ports/outbound/whatsapp';
import { MetaWhatsAppGateway, UnconfiguredWhatsAppGateway } from './meta-gateway';

/**
 * SYS-CRM-004 — a gateway that re-resolves its credentials on every call, so a credential saved
 * in CRM settings takes effect immediately: no restart, and no stale singleton in a different
 * bundle. The live Meta client is memoized per config fingerprint; when nothing send-capable is
 * configured, calls fail with the same operator-facing message as the unconfigured gateway.
 */
export class DynamicWhatsAppGateway implements WhatsAppGateway {
  private live: { fingerprint: string; gateway: MetaWhatsAppGateway } | null = null;
  private readonly unconfigured = new UnconfiguredWhatsAppGateway();

  constructor(private readonly resolveConfig: () => MetaWhatsAppConfig | null) {}

  get configured(): boolean {
    return this.resolveConfig() !== null;
  }

  // Methods are async so the unconfigured gateway's synchronous throw surfaces as a rejection,
  // matching how every caller already consumes the port.
  async sendText(args: SendTextArgs): Promise<SendResult> {
    return this.resolve().sendText(args);
  }
  async sendMedia(args: SendMediaArgs): Promise<SendResult> {
    return this.resolve().sendMedia(args);
  }
  async sendTemplate(args: SendTemplateArgs): Promise<SendResult> {
    return this.resolve().sendTemplate(args);
  }
  async markRead(waMessageId: string): Promise<void> {
    return this.resolve().markRead(waMessageId);
  }
  async verifyNumber(): Promise<PhoneNumberInfo> {
    return this.resolve().verifyNumber();
  }
  async resolveMedia(mediaId: string): Promise<ResolvedMedia> {
    return this.resolve().resolveMedia(mediaId);
  }
  async downloadMedia(url: string): Promise<DownloadedMedia> {
    return this.resolve().downloadMedia(url);
  }

  private resolve(): WhatsAppGateway {
    const config = this.resolveConfig();
    if (!config) return this.unconfigured;
    const fingerprint = JSON.stringify(config);
    if (this.live?.fingerprint !== fingerprint) {
      this.live = { fingerprint, gateway: new MetaWhatsAppGateway(config) };
    }
    return this.live.gateway;
  }
}
