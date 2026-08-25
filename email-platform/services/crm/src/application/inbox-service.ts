/**
 * SYS-CRM-002 — the shared WhatsApp inbox: inbound webhook events in, agent replies out.
 */

import { NotFoundError, ValidationError } from '@email-platform/domain-core';
import {
  applyInbound,
  applyOutbound,
  isWithinServiceWindow,
  markRead as markConversationRead,
  type Conversation,
  type ConversationStatus,
} from '../domain/conversation';
import { advanceStatus, messagePreview, type CrmMessage } from '../domain/message';
import { normalizePhone } from '../domain/phone';
import type {
  InboundMessageEvent,
  StatusUpdateEvent,
  WebhookEvent,
} from '../domain/webhook-payload';
import type { Clock, CrmRepo, IdGenerator } from '../ports/outbound/repositories';
import type { WhatsAppGateway } from '../ports/outbound/whatsapp';
import type { CrmContactsService } from './contacts-service';

export interface InboxDeps {
  repo: CrmRepo;
  clock: Clock;
  ids: IdGenerator;
  gateway: WhatsAppGateway;
  contacts: CrmContactsService;
}

/** What `receiveEvents` did, for the webhook route's log line. */
export interface IngestResult {
  messagesStored: number;
  duplicatesSkipped: number;
  statusesApplied: number;
  contactsCreated: number;
}

export class CrmInboxService {
  constructor(private readonly deps: InboxDeps) {}

  // ----------------------------------------------------------------- reads

  /** Most recently active thread first. */
  async listConversations(): Promise<Conversation[]> {
    const conversations = await this.deps.repo.conversations.list();
    return conversations.sort(
      (a, b) =>
        (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt) ||
        a.id.localeCompare(b.id),
    );
  }

  async getConversation(id: string): Promise<Conversation> {
    const conversation = await this.deps.repo.conversations.get(id);
    if (!conversation) throw new NotFoundError(`Conversation ${id} not found.`);
    return conversation;
  }

  /** Oldest first — thread reading order. */
  async listMessages(conversationId: string): Promise<CrmMessage[]> {
    const messages = await this.deps.repo.messages.list();
    return messages
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }

  /** True while a free-form reply is allowed; outside it, only an approved template will send. */
  async isWithinServiceWindow(conversationId: string): Promise<boolean> {
    return isWithinServiceWindow(await this.getConversation(conversationId), this.deps.clock.now());
  }

  // ------------------------------------------------------------ thread state

  async setStatus(conversationId: string, status: ConversationStatus): Promise<Conversation> {
    const conversation = await this.getConversation(conversationId);
    const updated: Conversation = {
      ...conversation,
      status,
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.conversations.save(updated);
    return updated;
  }

  /** `agentId` is an agent's email; null unassigns. */
  async assign(conversationId: string, agentId: string | null): Promise<Conversation> {
    const conversation = await this.getConversation(conversationId);
    const updated: Conversation = {
      ...conversation,
      assignedAgentId: agentId ?? undefined,
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.conversations.save(updated);
    return updated;
  }

  /**
   * Clears the unread badge and sends blue ticks for the newest inbound message. The Meta call is
   * best-effort: a read receipt failing must not stop the agent from reading the thread.
   */
  async markRead(conversationId: string): Promise<Conversation> {
    const conversation = await this.getConversation(conversationId);
    const updated = markConversationRead(conversation, this.deps.clock.now().toISOString());
    if (updated !== conversation) await this.deps.repo.conversations.save(updated);

    if (this.deps.gateway.configured) {
      const messages = await this.listMessages(conversationId);
      const lastInbound = [...messages].reverse().find((m) => m.senderType === 'customer');
      if (lastInbound?.waMessageId) {
        try {
          await this.deps.gateway.markRead(lastInbound.waMessageId);
        } catch {
          // Read receipts are cosmetic on Meta's side — never fail the agent's read for one.
        }
      }
    }
    return updated;
  }

  // --------------------------------------------------------------- outbound

  /**
   * Send a free-form text reply. The message row is written FIRST as `sending` so a send that dies
   * mid-flight leaves a visible failed bubble rather than silently vanishing from the thread.
   */
  async sendText(args: {
    conversationId: string;
    agentId: string;
    text: string;
    replyToWaMessageId?: string;
  }): Promise<CrmMessage> {
    const text = args.text.trim();
    if (!text) throw new ValidationError('Enter a message.');

    const conversation = await this.getConversation(args.conversationId);
    if (!this.deps.gateway.configured) {
      throw new ValidationError(
        'WhatsApp is not connected. Add the Meta credentials in CRM settings.',
      );
    }
    if (!isWithinServiceWindow(conversation, this.deps.clock.now())) {
      throw new ValidationError(
        'The 24-hour reply window has closed for this conversation. Send an approved template instead.',
      );
    }
    const contact = await this.deps.contacts.getContact(conversation.contactId);

    const pending = await this.appendMessage({
      conversationId: conversation.id,
      senderType: 'agent',
      senderId: args.agentId,
      contentType: 'text',
      contentText: text,
      replyToWaMessageId: args.replyToWaMessageId,
      status: 'sending',
    });

    try {
      const { waMessageId } = await this.deps.gateway.sendText({
        to: contact.phoneNormalized,
        text,
        replyToWaMessageId: args.replyToWaMessageId,
      });
      const sent: CrmMessage = { ...pending, waMessageId, status: 'sent' };
      await this.deps.repo.messages.save(sent);
      await this.deps.repo.conversations.save(
        applyOutbound(conversation, messagePreview(sent), sent.createdAt),
      );
      return sent;
    } catch (error: unknown) {
      const failed: CrmMessage = {
        ...pending,
        status: 'failed',
        errorMessage: error instanceof Error ? error.message : 'Send failed.',
      };
      await this.deps.repo.messages.save(failed);
      throw error;
    }
  }

  // ---------------------------------------------------------------- inbound

  /** Apply a whole webhook batch. Each event is independent — one bad event never drops the rest. */
  async receiveEvents(events: readonly WebhookEvent[]): Promise<IngestResult> {
    const result: IngestResult = {
      messagesStored: 0,
      duplicatesSkipped: 0,
      statusesApplied: 0,
      contactsCreated: 0,
    };
    for (const event of events) {
      if (event.kind === 'message') {
        const outcome = await this.receiveMessage(event);
        if (outcome.stored) result.messagesStored += 1;
        else result.duplicatesSkipped += 1;
        if (outcome.contactCreated) result.contactsCreated += 1;
      } else if (await this.applyStatus(event)) {
        result.statusesApplied += 1;
      }
    }
    return result;
  }

  private async receiveMessage(
    event: InboundMessageEvent,
  ): Promise<{ stored: boolean; contactCreated: boolean }> {
    // Meta retries a webhook until it gets a 200, so the same message id can arrive several times.
    const known = await this.findByWaMessageId(event.waMessageId);
    if (known) return { stored: false, contactCreated: false };

    const { contact, created } = await this.deps.contacts.upsertByPhone({
      phone: `+${normalizePhone(event.from)}`,
      name: event.profileName,
    });
    const conversation = await this.resolveConversation(contact.id);

    const message = await this.appendMessage({
      conversationId: conversation.id,
      senderType: 'customer',
      contentType: event.contentType,
      contentText: event.contentText,
      mediaId: event.mediaId,
      mediaType: event.mediaType,
      mediaFilename: event.mediaFilename,
      waMessageId: event.waMessageId,
      replyToWaMessageId: event.replyToWaMessageId,
      interactiveReplyId: event.interactiveReplyId,
      status: 'delivered',
      createdAt: event.occurredAt,
    });

    await this.deps.repo.conversations.save(
      applyInbound(conversation, messagePreview(message), event.occurredAt),
    );
    return { stored: true, contactCreated: created };
  }

  private async applyStatus(event: StatusUpdateEvent): Promise<boolean> {
    const message = await this.findByWaMessageId(event.waMessageId);
    if (!message) return false;
    const updated = advanceStatus(message, event.status, event.errorMessage);
    if (updated === message) return false;
    await this.deps.repo.messages.save(updated);
    return true;
  }

  /** The live thread for a contact, reusing the most recent one and creating one otherwise. */
  private async resolveConversation(contactId: string): Promise<Conversation> {
    const conversations = await this.deps.repo.conversations.list();
    const forContact = conversations
      .filter((c) => c.contactId === contactId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    // `applyInbound` reopens a closed thread, so the most recent one is always the right target.
    const existing = forContact[0];
    if (existing) return existing;

    const at = this.deps.clock.now().toISOString();
    const conversation: Conversation = {
      id: this.deps.ids.next('cnv'),
      contactId,
      status: 'open',
      unreadCount: 0,
      createdAt: at,
      updatedAt: at,
    };
    await this.deps.repo.conversations.save(conversation);
    return conversation;
  }

  private async findByWaMessageId(waMessageId: string): Promise<CrmMessage | null> {
    const messages = await this.deps.repo.messages.list();
    return messages.find((m) => m.waMessageId === waMessageId) ?? null;
  }

  private async appendMessage(
    draft: Omit<CrmMessage, 'id' | 'createdAt'> & { createdAt?: string },
  ): Promise<CrmMessage> {
    const message: CrmMessage = {
      ...draft,
      id: this.deps.ids.next('msg'),
      createdAt: draft.createdAt ?? this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.messages.save(message);
    return message;
  }
}
