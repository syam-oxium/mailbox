/**
 * SYS-CRM-002 — the live Meta WhatsApp Cloud API adapter.
 *
 * Every call takes a single named-argument object rather than positional strings: the port's own
 * shapes are all `{ to, text }`-like for the same reason, and a swapped `(phoneNumberId,
 * accessToken)` pair fails at runtime against Meta instead of at compile time.
 */

import type {
  DownloadedMedia,
  PhoneNumberInfo,
  ResolvedMedia,
  SendMediaArgs,
  SendResult,
  SendTemplateArgs,
  SendTextArgs,
  WhatsAppGateway,
} from '../../ports/outbound/whatsapp';

export interface MetaWhatsAppConfig {
  /** Meta's id for the business phone number that sends and receives. */
  phoneNumberId: string;
  /** Permanent system-user access token. */
  accessToken: string;
  /** Graph API version, e.g. "v21.0". */
  apiVersion?: string;
  /** Override for tests; defaults to Meta's Graph host. */
  baseUrl?: string;
}

const DEFAULT_API_VERSION = 'v21.0';
const DEFAULT_BASE_URL = 'https://graph.facebook.com';

interface MetaError {
  error?: { message?: string; code?: number; type?: string; error_data?: { details?: string } };
}

/** Meta returns its own error envelope on 4xx/5xx; surface its message, not just the status. */
async function metaError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = (await response.json()) as MetaError;
    const detail = body.error?.error_data?.details ?? body.error?.message;
    if (detail) return new Error(detail);
  } catch {
    // Body wasn't JSON — keep the fallback.
  }
  return new Error(fallback);
}

export class MetaWhatsAppGateway implements WhatsAppGateway {
  readonly configured = true;
  private readonly base: string;

  constructor(private readonly config: MetaWhatsAppConfig) {
    const version = config.apiVersion?.trim() || DEFAULT_API_VERSION;
    this.base = `${(config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')}/${version}`;
  }

  async sendText(args: SendTextArgs): Promise<SendResult> {
    return this.sendMessage({
      to: args.to,
      type: 'text',
      text: { body: args.text },
      ...this.context(args.replyToWaMessageId),
    });
  }

  async sendMedia(args: SendMediaArgs): Promise<SendResult> {
    // Meta rejects `caption` and `filename` on audio, and `filename` on anything but a document.
    const media: Record<string, unknown> = { link: args.link };
    if (args.caption && args.kind !== 'audio') media.caption = args.caption;
    if (args.kind === 'document' && args.filename) media.filename = args.filename;

    return this.sendMessage({
      to: args.to,
      type: args.kind,
      [args.kind]: media,
      ...this.context(args.replyToWaMessageId),
    });
  }

  async sendTemplate(args: SendTemplateArgs): Promise<SendResult> {
    const params = args.bodyParams ?? [];
    return this.sendMessage({
      to: args.to,
      type: 'template',
      template: {
        name: args.templateName,
        language: { code: args.language },
        ...(params.length
          ? {
              components: [
                { type: 'body', parameters: params.map((text) => ({ type: 'text', text })) },
              ],
            }
          : {}),
      },
    });
  }

  async markRead(waMessageId: string): Promise<void> {
    const response = await this.post(`${this.messagesUrl()}`, {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: waMessageId,
    });
    if (!response.ok) throw await metaError(response, `Mark-read failed: ${response.status}`);
  }

  async verifyNumber(): Promise<PhoneNumberInfo> {
    const url = `${this.base}/${this.config.phoneNumberId}?fields=id,display_phone_number,verified_name,quality_rating`;
    const response = await fetch(url, { headers: this.authHeaders() });
    if (!response.ok) throw await metaError(response, `Number lookup failed: ${response.status}`);
    const data = (await response.json()) as {
      id?: string;
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
    };
    return {
      id: data.id ?? this.config.phoneNumberId,
      displayPhoneNumber: data.display_phone_number ?? '',
      verifiedName: data.verified_name,
      qualityRating: data.quality_rating,
    };
  }

  async resolveMedia(mediaId: string): Promise<ResolvedMedia> {
    const response = await fetch(`${this.base}/${mediaId}`, { headers: this.authHeaders() });
    if (!response.ok) throw await metaError(response, `Media lookup failed: ${response.status}`);
    const data = (await response.json()) as {
      url?: string;
      mime_type?: string;
      file_size?: unknown;
    };
    if (!data.url) throw new Error('Meta returned no media URL.');
    // Documented as a number but observed as a numeric string; Number() covers both and NaN-guards.
    const size = Number(data.file_size);
    return {
      url: data.url,
      mimeType: data.mime_type || 'application/octet-stream',
      fileSize: Number.isFinite(size) && size >= 0 ? size : null,
    };
  }

  async downloadMedia(url: string): Promise<DownloadedMedia> {
    // The CDN URL from `resolveMedia` is authenticated too — the token goes on this request as well.
    const response = await fetch(url, { headers: this.authHeaders() });
    if (!response.ok) throw new Error(`Media download failed: ${response.status}`);
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') || 'application/octet-stream',
    };
  }

  // --------------------------------------------------------------- internals

  private messagesUrl(): string {
    return `${this.base}/${this.config.phoneNumberId}/messages`;
  }

  private authHeaders(): Record<string, string> {
    return { Authorization: `Bearer ${this.config.accessToken}` };
  }

  private context(replyToWaMessageId?: string): Record<string, unknown> {
    return replyToWaMessageId ? { context: { message_id: replyToWaMessageId } } : {};
  }

  private async sendMessage(payload: Record<string, unknown>): Promise<SendResult> {
    const response = await this.post(this.messagesUrl(), {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      ...payload,
    });
    if (!response.ok) throw await metaError(response, `WhatsApp send failed: ${response.status}`);
    const data = (await response.json()) as { messages?: { id?: string }[] };
    const waMessageId = data.messages?.[0]?.id;
    if (!waMessageId) throw new Error('Meta accepted the send but returned no message id.');
    return { waMessageId };
  }

  private post(url: string, body: Record<string, unknown>): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.authHeaders() },
      body: JSON.stringify(body),
    });
  }
}

/**
 * Stand-in used when no Meta credentials are configured. Reads keep working (the inbox renders,
 * empty); anything that would touch Meta fails with the one message that tells an operator what to
 * do, instead of a stack trace about an undefined token.
 */
export class UnconfiguredWhatsAppGateway implements WhatsAppGateway {
  readonly configured = false;

  private fail(): never {
    throw new Error(
      'WhatsApp is not connected. Set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN to enable sending.',
    );
  }

  sendText(): Promise<SendResult> {
    this.fail();
  }
  sendMedia(): Promise<SendResult> {
    this.fail();
  }
  sendTemplate(): Promise<SendResult> {
    this.fail();
  }
  markRead(): Promise<void> {
    this.fail();
  }
  verifyNumber(): Promise<PhoneNumberInfo> {
    this.fail();
  }
  resolveMedia(): Promise<ResolvedMedia> {
    this.fail();
  }
  downloadMedia(): Promise<DownloadedMedia> {
    this.fail();
  }
}
