/**
 * SYS-CRM-002 — a conversation: the running thread with one contact on the shared WhatsApp number.
 *
 * One OPEN-or-PENDING conversation per contact at a time. A closed thread is never reused as-is —
 * an inbound message reopens it — so the list stays a work queue rather than an archive.
 */

export type ConversationStatus = 'open' | 'pending' | 'closed';

export interface Conversation {
  id: string;
  contactId: string;
  status: ConversationStatus;
  /** Agent email the thread is assigned to; undefined means unassigned. */
  assignedAgentId?: string;
  lastMessageText?: string;
  lastMessageAt?: string;
  /** Inbound messages the team has not opened yet. */
  unreadCount: number;
  /**
   * When the customer last messaged us. Meta only allows free-form replies for 24h after this —
   * outside the window a message must go out as an approved template.
   */
  lastInboundAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** Meta's customer-service window: free-form replies are allowed for 24h after the last inbound. */
export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** True while a free-form (non-template) reply is still allowed. */
export function isWithinServiceWindow(conversation: Conversation, now: Date): boolean {
  if (!conversation.lastInboundAt) return false;
  const last = Date.parse(conversation.lastInboundAt);
  if (Number.isNaN(last)) return false;
  return now.getTime() - last < SERVICE_WINDOW_MS;
}

/** Milliseconds left in the service window; 0 once it has closed. */
export function serviceWindowRemainingMs(conversation: Conversation, now: Date): number {
  if (!conversation.lastInboundAt) return 0;
  const last = Date.parse(conversation.lastInboundAt);
  if (Number.isNaN(last)) return 0;
  return Math.max(0, SERVICE_WINDOW_MS - (now.getTime() - last));
}

/** Immutable — the thread as it stands after an inbound customer message. */
export function applyInbound(
  conversation: Conversation,
  preview: string,
  at: string,
): Conversation {
  return {
    ...conversation,
    // A closed thread reopens: the customer is talking to us again, so it belongs back in the queue.
    status: conversation.status === 'closed' ? 'open' : conversation.status,
    lastMessageText: preview,
    lastMessageAt: at,
    lastInboundAt: at,
    unreadCount: conversation.unreadCount + 1,
    updatedAt: at,
  };
}

/** Immutable — the thread as it stands after we send. Outbound never touches the unread count. */
export function applyOutbound(
  conversation: Conversation,
  preview: string,
  at: string,
): Conversation {
  return { ...conversation, lastMessageText: preview, lastMessageAt: at, updatedAt: at };
}

/** Immutable — clears the unread badge. */
export function markRead(conversation: Conversation, at: string): Conversation {
  if (conversation.unreadCount === 0) return conversation;
  return { ...conversation, unreadCount: 0, updatedAt: at };
}
