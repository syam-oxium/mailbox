/**
 * SYS-CRM-002 — one WhatsApp message in a conversation.
 *
 * `waMessageId` is Meta's own id (`wamid...`): the join key for the delivery-status webhooks that
 * arrive later, and the de-duplication key for redelivered inbound payloads (Meta retries).
 */

export type SenderType = 'customer' | 'agent' | 'bot';

export type ContentType =
  | 'text'
  | 'image'
  | 'video'
  | 'document'
  | 'audio'
  | 'location'
  | 'template'
  | 'interactive'
  | 'unsupported';

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface CrmMessage {
  id: string;
  conversationId: string;
  senderType: SenderType;
  /** Agent email for `agent`; undefined for customer/bot. */
  senderId?: string;
  contentType: ContentType;
  contentText?: string;
  /**
   * Meta media id for INBOUND media. Meta's own CDN URL expires within minutes, so the id is what
   * is durable — the UI streams the bytes through the media proxy, which resolves it on demand.
   */
  mediaId?: string;
  /** Public URL for OUTBOUND media (what we handed Meta to fetch). */
  mediaUrl?: string;
  mediaType?: string;
  mediaFilename?: string;
  /** Meta's message id. Absent only while an outbound message is still `sending`. */
  waMessageId?: string;
  /** Meta's id of the message this one quotes. */
  replyToWaMessageId?: string;
  /** Stable id of the button/list row a customer tapped (`interactive` only). */
  interactiveReplyId?: string;
  status: MessageStatus;
  /** Meta's error text when `status === 'failed'`. */
  errorMessage?: string;
  createdAt: string;
}

const STATUS_RANK: Record<MessageStatus, number> = {
  sending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

/**
 * True when `next` is a forward step. Meta delivers status webhooks out of order often enough that
 * a naive assignment lets a late `sent` overwrite an already-recorded `read`; `failed` is terminal
 * and always wins because it carries the operator-visible reason.
 */
export function isStatusAdvance(current: MessageStatus, next: MessageStatus): boolean {
  if (current === 'failed') return false;
  if (next === 'failed') return true;
  return STATUS_RANK[next] > STATUS_RANK[current];
}

/** Immutable — returns a copy at the new status, or the original when the update is stale. */
export function advanceStatus(
  message: CrmMessage,
  next: MessageStatus,
  errorMessage?: string,
): CrmMessage {
  if (!isStatusAdvance(message.status, next)) return message;
  return { ...message, status: next, ...(errorMessage ? { errorMessage } : {}) };
}

/** One-line summary for the conversation list. Media without a caption shows its kind. */
export function messagePreview(message: CrmMessage): string {
  if (message.contentText?.trim()) return message.contentText.trim();
  switch (message.contentType) {
    case 'image':
      return '📷 Photo';
    case 'video':
      return '🎬 Video';
    case 'audio':
      return '🎤 Voice message';
    case 'document':
      return `📄 ${message.mediaFilename ?? 'Document'}`;
    case 'location':
      return '📍 Location';
    default:
      return 'Message';
  }
}
