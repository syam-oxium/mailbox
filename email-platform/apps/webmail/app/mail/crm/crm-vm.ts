import { platform } from '@app/lib/platform';
import {
  contactDisplayName,
  formatPhone,
  serviceWindowRemainingMs,
  isWithinServiceWindow,
  pipelineValueMinor,
  type Conversation,
  type CrmContact,
  type CrmMessage,
  type Deal,
  type Pipeline,
  type PipelineStage,
} from '@email-platform/crm';
import {
  formatMoney,
  type ContactVM,
  type ConversationVM,
  type DealVM,
  type MessageVM,
  type PipelineVM,
} from './crm-lib';

/** Server-only mappers: domain records → the plain objects client components receive. */

export function toContactVM(contact: CrmContact): ContactVM {
  return {
    id: contact.id,
    name: contactDisplayName(contact),
    phone: formatPhone(contact.phoneNormalized),
    email: contact.email,
    company: contact.company,
    notes: contact.notes,
    createdAt: contact.createdAt,
  };
}

export function toConversationVM(
  conversation: Conversation,
  contact: CrmContact,
  now: Date,
): ConversationVM {
  return {
    id: conversation.id,
    contact: toContactVM(contact),
    status: conversation.status,
    assignedAgentId: conversation.assignedAgentId,
    lastMessageText: conversation.lastMessageText,
    lastMessageAt: conversation.lastMessageAt,
    unreadCount: conversation.unreadCount,
    withinServiceWindow: isWithinServiceWindow(conversation, now),
    serviceWindowHoursLeft: Math.floor(serviceWindowRemainingMs(conversation, now) / 3_600_000),
  };
}

export function toMessageVM(message: CrmMessage): MessageVM {
  return {
    id: message.id,
    senderType: message.senderType,
    senderId: message.senderId,
    contentType: message.contentType,
    contentText: message.contentText,
    // Meta's own CDN URL expires in minutes, so inbound media is always streamed through the proxy.
    mediaUrl: message.mediaId
      ? `/api/crm/media/${encodeURIComponent(message.mediaId)}`
      : message.mediaUrl,
    mediaType: message.mediaType,
    mediaFilename: message.mediaFilename,
    status: message.status,
    errorMessage: message.errorMessage,
    createdAt: message.createdAt,
    interactiveReplyId: message.interactiveReplyId,
  };
}

export function toDealVM(deal: Deal, currency: string, contactName: string | undefined): DealVM {
  return {
    id: deal.id,
    stageId: deal.stageId,
    title: deal.title,
    value: formatMoney(deal.valueMinor, currency),
    valueMinor: deal.valueMinor,
    contactName,
    assignedTo: deal.assignedTo,
    status: deal.status,
    expectedCloseDate: deal.expectedCloseDate,
  };
}

export function toPipelineVM(
  pipeline: Pipeline,
  stages: PipelineStage[],
  deals: Deal[],
  contactNames: Map<string, string>,
): PipelineVM {
  return {
    id: pipeline.id,
    name: pipeline.name,
    currency: pipeline.currency,
    stages: stages.map((s) => ({ id: s.id, name: s.name, color: s.color })),
    deals: deals.map((d) =>
      toDealVM(d, pipeline.currency, d.contactId ? contactNames.get(d.contactId) : undefined),
    ),
    openValue: formatMoney(pipelineValueMinor(deals), pipeline.currency),
  };
}

/** Every conversation with its contact hydrated, newest activity first. */
export async function loadConversations(now = new Date()): Promise<ConversationVM[]> {
  const [conversations, contacts] = await Promise.all([
    platform.crm.inbox.listConversations(),
    platform.crm.contacts.listContacts(),
  ]);
  const byId = new Map(contacts.map((c) => [c.id, c]));
  return conversations.flatMap((conversation) => {
    const contact = byId.get(conversation.contactId);
    // A conversation whose contact was deleted has nothing to render against — skip it.
    return contact ? [toConversationVM(conversation, contact, now)] : [];
  });
}
