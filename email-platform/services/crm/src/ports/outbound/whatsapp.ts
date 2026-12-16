/**
 * SYS-CRM-002 — the outbound WhatsApp port. The application layer knows only this interface; the
 * Meta Cloud API client is one adapter behind it (ADR-0003: swapping transport is an adapter
 * change, not a domain change).
 */

export interface SendTextArgs {
  /** Recipient `wa_id` — digits only. */
  to: string;
  text: string;
  /** Meta message id to quote, rendering the send as a reply. */
  replyToWaMessageId?: string;
}

export type MediaKind = 'image' | 'video' | 'document' | 'audio';

export interface SendMediaArgs {
  to: string;
  kind: MediaKind;
  /** Publicly fetchable URL — Meta pulls the bytes itself at send time. */
  link: string;
  caption?: string;
  filename?: string;
  replyToWaMessageId?: string;
}

export interface SendTemplateArgs {
  to: string;
  templateName: string;
  /** BCP-47-ish language code Meta approved the template under, e.g. "en_US". */
  language: string;
  /** Positional `{{1}}`, `{{2}}` … substitutions for the template body. */
  bodyParams?: string[];
}

export interface SendResult {
  waMessageId: string;
}

export interface ResolvedMedia {
  url: string;
  mimeType: string;
  /** Meta's `file_size` in bytes; null when absent or non-numeric. */
  fileSize: number | null;
}

export interface DownloadedMedia {
  bytes: Uint8Array;
  contentType: string;
}

/** What the connected business number looks like from Meta's side. */
export interface PhoneNumberInfo {
  id: string;
  displayPhoneNumber: string;
  verifiedName?: string;
  qualityRating?: string;
}

/** Credentials and endpoint the live gateway connects with. */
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

export interface WhatsAppGateway {
  /** True when credentials are present; false makes the UI show "not connected" instead of erroring. */
  readonly configured: boolean;
  sendText(args: SendTextArgs): Promise<SendResult>;
  sendMedia(args: SendMediaArgs): Promise<SendResult>;
  sendTemplate(args: SendTemplateArgs): Promise<SendResult>;
  /** Blue ticks on the customer's side. Best-effort — a failure must not fail the read itself. */
  markRead(waMessageId: string): Promise<void>;
  /** Round-trips the configured number to Meta; the connection check in CRM settings. */
  verifyNumber(): Promise<PhoneNumberInfo>;
  /** Step one of the media proxy: media id → short-lived authenticated CDN URL. */
  resolveMedia(mediaId: string): Promise<ResolvedMedia>;
  /** Step two: fetch the bytes behind a resolved URL. */
  downloadMedia(url: string): Promise<DownloadedMedia>;
}
