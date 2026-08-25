/**
 * Client-safe view models for the CRM section.
 *
 * Client components import ONLY from here — never from `@email-platform/crm`, whose index pulls in
 * node:fs and node:crypto through the file store and would leak into the browser bundle.
 */

export type ConversationStatus = 'open' | 'pending' | 'closed';
export type SenderType = 'customer' | 'agent' | 'bot';
export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
export type DealStatus = 'open' | 'won' | 'lost';

export interface ContactVM {
  id: string;
  name: string;
  phone: string;
  email?: string;
  company?: string;
  notes?: string;
  createdAt: string;
}

export interface ConversationVM {
  id: string;
  contact: ContactVM;
  status: ConversationStatus;
  assignedAgentId?: string;
  lastMessageText?: string;
  lastMessageAt?: string;
  unreadCount: number;
  /** False once Meta's 24-hour free-form reply window has closed. */
  withinServiceWindow: boolean;
  /** Whole hours left in that window; 0 once it has closed. */
  serviceWindowHoursLeft: number;
}

export interface MessageVM {
  id: string;
  senderType: SenderType;
  senderId?: string;
  contentType: string;
  contentText?: string;
  /** Media-proxy path for inbound media; absent for text. */
  mediaUrl?: string;
  mediaType?: string;
  mediaFilename?: string;
  status: MessageStatus;
  errorMessage?: string;
  createdAt: string;
  interactiveReplyId?: string;
}

export interface StageVM {
  id: string;
  name: string;
  color: string;
}

export interface DealVM {
  id: string;
  stageId: string;
  title: string;
  /** Already formatted in the pipeline's currency. */
  value: string;
  valueMinor: number;
  contactName?: string;
  assignedTo?: string;
  status: DealStatus;
  expectedCloseDate?: string;
}

export interface PipelineVM {
  id: string;
  name: string;
  currency: string;
  stages: StageVM[];
  deals: DealVM[];
  /** Formatted total of the open deals. */
  openValue: string;
}

/** Minor units → a localised amount, e.g. 1_200_00 + "USD" → "$1,200.00". */
export function formatMoney(valueMinor: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(valueMinor / 100);
}

/** "2 min ago" / "3 h ago" / a date once it is older than a week. */
export function formatRelative(iso: string | undefined, now = Date.now()): string {
  if (!iso) return '';
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString();
}

/** Tick marks under an outbound bubble. */
export function statusLabel(status: MessageStatus): string {
  switch (status) {
    case 'sending':
      return 'Sending…';
    case 'sent':
      return 'Sent';
    case 'delivered':
      return 'Delivered';
    case 'read':
      return 'Read';
    case 'failed':
      return 'Failed';
  }
}
