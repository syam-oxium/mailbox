import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCrm, type CrmComposition } from '../../src';
import type { CrmService } from '../../src/application/crm-service';
import type { WhatsAppGateway } from '../../src/ports/outbound/whatsapp';
import { parseWebhookPayload } from '../../src/domain/webhook-payload';
import { SERVICE_WINDOW_MS } from '../../src/domain/conversation';

/** A gateway that records sends and can be made to fail. */
function fakeGateway(overrides: Partial<WhatsAppGateway> = {}): WhatsAppGateway {
  return {
    configured: true,
    sendText: vi.fn(async () => ({ waMessageId: 'wamid.out' })),
    sendMedia: vi.fn(async () => ({ waMessageId: 'wamid.out' })),
    sendTemplate: vi.fn(async () => ({ waMessageId: 'wamid.out' })),
    markRead: vi.fn(async () => {}),
    verifyNumber: vi.fn(async () => ({ id: 'pn-1', displayPhoneNumber: '+15550100' })),
    resolveMedia: vi.fn(async () => ({ url: 'https://cdn', mimeType: 'image/jpeg', fileSize: 1 })),
    downloadMedia: vi.fn(async () => ({ bytes: new Uint8Array(), contentType: 'image/jpeg' })),
    ...overrides,
  };
}

function inboundText(waMessageId: string, at: Date, body = 'Hello') {
  return parseWebhookPayload({
    entry: [
      {
        id: 'waba',
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: 'pn-1' },
              contacts: [{ profile: { name: 'Ada' }, wa_id: '14155550100' }],
              messages: [
                {
                  id: waMessageId,
                  from: '14155550100',
                  timestamp: String(Math.floor(at.getTime() / 1000)),
                  type: 'text',
                  text: { body },
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

describe('CrmInboxService', () => {
  const NOW = new Date('2026-08-25T10:00:00.000Z');
  let crm: CrmService;
  let deps: CrmComposition;
  let gateway: WhatsAppGateway;

  beforeEach(() => {
    gateway = fakeGateway();
    const composed = createCrm({ gateway, clock: { now: () => NOW } });
    crm = composed.service;
    deps = composed.deps;
  });

  it('creates the contact and the conversation from a first inbound message', async () => {
    const result = await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    expect(result).toMatchObject({ messagesStored: 1, contactsCreated: 1 });

    const [contact] = await crm.contacts.listContacts();
    if (!contact) throw new Error('expected a contact');
    expect(contact).toMatchObject({ phoneNormalized: '14155550100', name: 'Ada' });

    const conversation = (await crm.inbox.listConversations())[0]!;
    expect(conversation).toMatchObject({
      contactId: contact.id,
      status: 'open',
      unreadCount: 1,
      lastMessageText: 'Hello',
    });
  });

  it('reuses the contact and thread on the next message', async () => {
    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const result = await crm.inbox.receiveEvents(inboundText('wamid.2', NOW, 'Again'));

    expect(result).toMatchObject({ messagesStored: 1, contactsCreated: 0 });
    expect(await crm.contacts.listContacts()).toHaveLength(1);
    const conversation = (await crm.inbox.listConversations())[0]!;
    expect(conversation.unreadCount).toBe(2);
    expect(await crm.inbox.listMessages(conversation.id)).toHaveLength(2);
  });

  it('skips a redelivered message id instead of duplicating the bubble', async () => {
    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const result = await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));

    expect(result).toMatchObject({ messagesStored: 0, duplicatesSkipped: 1 });
    const conversation = (await crm.inbox.listConversations())[0]!;
    expect(await crm.inbox.listMessages(conversation.id)).toHaveLength(1);
    expect(conversation.unreadCount).toBe(1);
  });

  it('reopens a closed thread when the customer writes again', async () => {
    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const conversation = (await crm.inbox.listConversations())[0]!;
    await crm.inbox.setStatus(conversation.id, 'closed');

    await crm.inbox.receiveEvents(inboundText('wamid.2', NOW));
    expect((await crm.inbox.getConversation(conversation.id)).status).toBe('open');
    expect(await crm.inbox.listConversations()).toHaveLength(1);
  });

  it('sends a reply, records Meta’s id, and leaves the unread count alone', async () => {
    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const conversation = (await crm.inbox.listConversations())[0]!;

    const sent = await crm.inbox.sendText({
      conversationId: conversation.id,
      agentId: 'agent@acme.com',
      text: '  On it  ',
    });

    expect(sent).toMatchObject({
      senderType: 'agent',
      status: 'sent',
      waMessageId: 'wamid.out',
      contentText: 'On it',
    });
    expect(gateway.sendText).toHaveBeenCalledWith({
      to: '14155550100',
      text: 'On it',
      replyToWaMessageId: undefined,
    });
    expect((await crm.inbox.getConversation(conversation.id)).unreadCount).toBe(1);
  });

  it('keeps a failed send visible in the thread', async () => {
    gateway = fakeGateway({
      sendText: vi.fn(async () => {
        throw new Error('Recipient not in allowed list');
      }),
    });
    const composed = createCrm({ gateway, clock: { now: () => NOW } });
    crm = composed.service;

    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const conversation = (await crm.inbox.listConversations())[0]!;

    await expect(
      crm.inbox.sendText({ conversationId: conversation.id, agentId: 'a@acme.com', text: 'hi' }),
    ).rejects.toThrow('Recipient not in allowed list');

    const messages = await crm.inbox.listMessages(conversation.id);
    expect(messages.find((m) => m.senderType === 'agent')).toMatchObject({
      status: 'failed',
      errorMessage: 'Recipient not in allowed list',
    });
  });

  it('refuses a free-form reply once the 24-hour window has closed', async () => {
    const stale = new Date(NOW.getTime() - SERVICE_WINDOW_MS - 1000);
    await crm.inbox.receiveEvents(inboundText('wamid.1', stale));
    const conversation = (await crm.inbox.listConversations())[0]!;

    await expect(
      crm.inbox.sendText({ conversationId: conversation.id, agentId: 'a@acme.com', text: 'hi' }),
    ).rejects.toThrow(/24-hour reply window/);
    expect(gateway.sendText).not.toHaveBeenCalled();
    expect(await crm.inbox.isWithinServiceWindow(conversation.id)).toBe(false);
  });

  it('advances a message status but ignores a stale one', async () => {
    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const conversation = (await crm.inbox.listConversations())[0]!;
    await crm.inbox.sendText({
      conversationId: conversation.id,
      agentId: 'a@acme.com',
      text: 'hi',
    });

    const status = (value: string) => [
      {
        kind: 'status' as const,
        waMessageId: 'wamid.out',
        status: value as 'read',
        occurredAt: NOW.toISOString(),
        recipientId: '1',
      },
    ];
    expect(await crm.inbox.receiveEvents(status('read'))).toMatchObject({ statusesApplied: 1 });
    // Meta redelivers out of order — a late `sent` must not undo an already-recorded `read`.
    expect(await crm.inbox.receiveEvents(status('sent'))).toMatchObject({ statusesApplied: 0 });

    // Look the message up by Meta's id: the inbound and outbound rows share a createdAt under the
    // frozen clock, so positional indexing would pick between them by random id.
    const messages = await crm.inbox.listMessages(conversation.id);
    expect(messages.find((m) => m.waMessageId === 'wamid.out')?.status).toBe('read');
  });

  it('clears the badge and sends blue ticks on read', async () => {
    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const conversation = (await crm.inbox.listConversations())[0]!;

    await crm.inbox.markRead(conversation.id);
    expect(gateway.markRead).toHaveBeenCalledWith('wamid.1');
    expect((await crm.inbox.getConversation(conversation.id)).unreadCount).toBe(0);
  });

  it('still clears the badge when Meta rejects the read receipt', async () => {
    gateway = fakeGateway({
      markRead: vi.fn(async () => {
        throw new Error('token expired');
      }),
    });
    crm = createCrm({ gateway, clock: { now: () => NOW } }).service;
    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const conversation = (await crm.inbox.listConversations())[0]!;

    await expect(crm.inbox.markRead(conversation.id)).resolves.toMatchObject({ unreadCount: 0 });
  });

  it('reports an overview across the module', async () => {
    await crm.inbox.receiveEvents(inboundText('wamid.1', NOW));
    const pipeline = await crm.pipelines.createPipeline('Sales');
    await crm.pipelines.createDeal({
      pipelineId: pipeline.id,
      title: 'Renewal',
      valueMinor: 250_00,
    });

    await expect(crm.overview()).resolves.toMatchObject({
      openConversations: 1,
      unassignedConversations: 1,
      unreadMessages: 1,
      contacts: 1,
      openDeals: 1,
      openPipelineValueMinor: 25000,
      whatsappConnected: true,
    });
    expect(deps.repo).toBeDefined();
  });
});
