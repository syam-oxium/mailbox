/**
 * SYS-CRM-002 — the Meta WhatsApp Cloud API webhook payload, parsed into domain events.
 *
 * Pure: no network, no clock, no store. Media arrive as Meta *ids* here; resolving one to bytes is
 * an adapter's job, so the whole fan-out of message shapes stays unit-testable without a gateway.
 *
 * Reference: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples
 */

import type { ContentType, MessageStatus } from './message';

/** A customer message as Meta delivers it. */
export interface InboundMessageEvent {
  kind: 'message';
  /** Meta's `wamid...` — the de-duplication key for redelivered payloads. */
  waMessageId: string;
  /** The business phone number id that received it (which of our numbers). */
  phoneNumberId: string;
  /** Sender's `wa_id` — digits only. */
  from: string;
  /** WhatsApp profile name, when Meta includes the contacts block. */
  profileName?: string;
  /** ISO timestamp derived from Meta's unix seconds. */
  occurredAt: string;
  contentType: ContentType;
  contentText?: string;
  /** Meta media id, to be resolved by the gateway. */
  mediaId?: string;
  mediaType?: string;
  mediaFilename?: string;
  replyToWaMessageId?: string;
  interactiveReplyId?: string;
}

/** A delivery-status update for a message WE sent. */
export interface StatusUpdateEvent {
  kind: 'status';
  waMessageId: string;
  status: MessageStatus;
  occurredAt: string;
  recipientId: string;
  errorMessage?: string;
}

export type WebhookEvent = InboundMessageEvent | StatusUpdateEvent;

/** Meta sends unix *seconds* as a string. */
function toIso(timestamp: string | undefined): string {
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || seconds <= 0) return new Date(0).toISOString();
  return new Date(seconds * 1000).toISOString();
}

interface RawMedia {
  id?: string;
  mime_type?: string;
  filename?: string;
  caption?: string;
}

interface RawMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  image?: RawMedia;
  video?: RawMedia;
  document?: RawMedia;
  audio?: RawMedia;
  sticker?: RawMedia;
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  reaction?: { message_id?: string; emoji?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string; description?: string };
  };
  button?: { text?: string; payload?: string };
  context?: { id?: string };
}

type ContentFields = Pick<
  InboundMessageEvent,
  'contentType' | 'contentText' | 'mediaId' | 'mediaType' | 'mediaFilename' | 'interactiveReplyId'
>;

/** The media-bearing shapes, mapped to the `ContentType` the inbox renders. */
const MEDIA_KINDS: Record<string, ContentType> = {
  image: 'image',
  video: 'video',
  document: 'document',
  audio: 'audio',
  // Stickers are images under the hood — rendering them as such gives the bubble an <img>.
  sticker: 'image',
};

function readContent(message: RawMessage): ContentFields {
  const type = message.type ?? '';

  if (type === 'text') return { contentType: 'text', contentText: message.text?.body };

  const mediaKind = MEDIA_KINDS[type];
  if (mediaKind) {
    const media = (message as Record<string, RawMedia | undefined>)[type];
    if (!media?.id) return { contentType: mediaKind };
    return {
      contentType: mediaKind,
      // A document's own filename is the fallback caption — "invoice.pdf" beats a bare "Document".
      contentText: media.caption ?? (type === 'document' ? media.filename : undefined),
      mediaId: media.id,
      mediaType: media.mime_type,
      mediaFilename: media.filename,
    };
  }

  if (type === 'location' && message.location) {
    const { name, address, latitude, longitude } = message.location;
    const label = [name, address, `${latitude},${longitude}`].filter(Boolean).join(' — ');
    return { contentType: 'location', contentText: label };
  }

  if (type === 'reaction') return { contentType: 'text', contentText: message.reaction?.emoji };

  if (type === 'interactive') {
    // The customer tapped a reply button or list row on something we sent. Show the human-readable
    // title, keep the stable id separately — routing keys off the id, never the label.
    const reply = message.interactive?.button_reply ?? message.interactive?.list_reply;
    return {
      contentType: 'interactive',
      contentText: reply?.title ?? reply?.id ?? '[Interactive reply]',
      interactiveReplyId: reply?.id,
    };
  }

  if (type === 'button') {
    // Quick-reply tap on a TEMPLATE message. Meta uses a different envelope from `interactive`
    // above: the label in `button.text`, the routing value in `button.payload`. Each may be the
    // only one present, so both fall back to the other.
    const payload = message.button?.payload;
    const label = message.button?.text;
    return {
      contentType: 'interactive',
      contentText: label ?? payload,
      interactiveReplyId: payload ?? label,
    };
  }

  return { contentType: 'unsupported', contentText: `[Unsupported message type: ${type}]` };
}

/** Meta's status vocabulary, narrowed to ours. `sent`/`delivered`/`read`/`failed` only. */
function readStatus(raw: string | undefined): MessageStatus | null {
  return raw === 'sent' || raw === 'delivered' || raw === 'read' || raw === 'failed' ? raw : null;
}

/**
 * Flatten a webhook body into the events we act on, skipping anything unrecognised. Meta batches
 * entries and changes, and adds new `field` types over time — an unknown field must be ignored,
 * not rejected, or the endpoint starts 500ing on Meta's next release and they back off deliveries.
 */
export function parseWebhookPayload(body: unknown): WebhookEvent[] {
  const events: WebhookEvent[] = [];
  const entries = (body as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return events;

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] })?.changes;
    if (!Array.isArray(changes)) continue;

    for (const change of changes) {
      const { field, value } = (change ?? {}) as {
        field?: string;
        value?: {
          metadata?: { phone_number_id?: string };
          contacts?: { profile?: { name?: string }; wa_id?: string }[];
          messages?: RawMessage[];
          statuses?: {
            id?: string;
            status?: string;
            timestamp?: string;
            recipient_id?: string;
            errors?: { title?: string; message?: string }[];
          }[];
        };
      };
      if (field !== 'messages' || !value) continue;

      const phoneNumberId = value.metadata?.phone_number_id ?? '';
      const nameByWaId = new Map<string, string>();
      for (const contact of value.contacts ?? []) {
        if (contact?.wa_id && contact.profile?.name)
          nameByWaId.set(contact.wa_id, contact.profile.name);
      }

      for (const message of value.messages ?? []) {
        if (!message?.id || !message.from) continue;
        events.push({
          kind: 'message',
          waMessageId: message.id,
          phoneNumberId,
          from: message.from,
          profileName: nameByWaId.get(message.from),
          occurredAt: toIso(message.timestamp),
          replyToWaMessageId: message.context?.id,
          ...readContent(message),
        });
      }

      for (const status of value.statuses ?? []) {
        const narrowed = readStatus(status?.status);
        if (!status?.id || !narrowed) continue;
        const error = status.errors?.[0];
        events.push({
          kind: 'status',
          waMessageId: status.id,
          status: narrowed,
          occurredAt: toIso(status.timestamp),
          recipientId: status.recipient_id ?? '',
          errorMessage: error ? (error.message ?? error.title) : undefined,
        });
      }
    }
  }

  return events;
}
