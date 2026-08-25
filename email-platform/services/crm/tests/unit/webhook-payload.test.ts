import { describe, expect, it } from 'vitest';
import { parseWebhookPayload } from '../../src/domain/webhook-payload';

function envelope(value: Record<string, unknown>, field = 'messages') {
  return {
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba-1', changes: [{ field, value }] }],
  };
}

const metadata = { display_phone_number: '15550100', phone_number_id: 'pn-1' };

describe('parseWebhookPayload', () => {
  it('reads a text message with the sender profile name', () => {
    const events = parseWebhookPayload(
      envelope({
        metadata,
        contacts: [{ profile: { name: 'Ada Lovelace' }, wa_id: '14155550100' }],
        messages: [
          {
            id: 'wamid.1',
            from: '14155550100',
            timestamp: '1700000000',
            type: 'text',
            text: { body: 'Hello' },
          },
        ],
      }),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: 'message',
      waMessageId: 'wamid.1',
      from: '14155550100',
      profileName: 'Ada Lovelace',
      phoneNumberId: 'pn-1',
      contentType: 'text',
      contentText: 'Hello',
      occurredAt: '2023-11-14T22:13:20.000Z',
    });
  });

  it('carries media as an id, not a URL', () => {
    const [event] = parseWebhookPayload(
      envelope({
        metadata,
        messages: [
          {
            id: 'wamid.2',
            from: '14155550100',
            timestamp: '1700000000',
            type: 'image',
            image: { id: 'media-9', mime_type: 'image/jpeg', caption: 'the invoice' },
          },
        ],
      }),
    );
    expect(event).toMatchObject({
      contentType: 'image',
      mediaId: 'media-9',
      contentText: 'the invoice',
    });
  });

  it('falls back to the document filename when there is no caption', () => {
    const [event] = parseWebhookPayload(
      envelope({
        metadata,
        messages: [
          {
            id: 'wamid.3',
            from: '1',
            timestamp: '1700000000',
            type: 'document',
            document: { id: 'm', mime_type: 'application/pdf', filename: 'invoice.pdf' },
          },
        ],
      }),
    );
    expect(event).toMatchObject({ contentText: 'invoice.pdf', mediaFilename: 'invoice.pdf' });
  });

  it('renders a sticker as an image so the bubble shows it', () => {
    const [event] = parseWebhookPayload(
      envelope({
        metadata,
        messages: [
          {
            id: 'w',
            from: '1',
            timestamp: '1700000000',
            type: 'sticker',
            sticker: { id: 's', mime_type: 'image/webp' },
          },
        ],
      }),
    );
    expect(event).toMatchObject({ contentType: 'image', mediaId: 's' });
  });

  it('keeps the routing id separate from the label for interactive replies', () => {
    const [event] = parseWebhookPayload(
      envelope({
        metadata,
        messages: [
          {
            id: 'w',
            from: '1',
            timestamp: '1700000000',
            type: 'interactive',
            interactive: {
              type: 'button_reply',
              button_reply: { id: 'existing_customer', title: 'Existing customer' },
            },
          },
        ],
      }),
    );
    expect(event).toMatchObject({
      contentType: 'interactive',
      contentText: 'Existing customer',
      interactiveReplyId: 'existing_customer',
    });
  });

  it('handles a template quick-reply tap, which uses its own envelope', () => {
    const [event] = parseWebhookPayload(
      envelope({
        metadata,
        messages: [
          {
            id: 'w',
            from: '1',
            timestamp: '1700000000',
            type: 'button',
            button: { text: 'Yes please', payload: 'YES' },
          },
        ],
      }),
    );
    expect(event).toMatchObject({ contentText: 'Yes please', interactiveReplyId: 'YES' });
  });

  it('records the quoted message for a swipe reply', () => {
    const [event] = parseWebhookPayload(
      envelope({
        metadata,
        messages: [
          {
            id: 'w',
            from: '1',
            timestamp: '1700000000',
            type: 'text',
            text: { body: 'yes' },
            context: { id: 'wamid.orig' },
          },
        ],
      }),
    );
    expect(event).toMatchObject({ replyToWaMessageId: 'wamid.orig' });
  });

  it('degrades an unknown message type instead of dropping it', () => {
    const [event] = parseWebhookPayload(
      envelope({
        metadata,
        messages: [{ id: 'w', from: '1', timestamp: '1700000000', type: 'contacts' }],
      }),
    );
    expect(event).toMatchObject({
      contentType: 'unsupported',
      contentText: '[Unsupported message type: contacts]',
    });
  });

  it('reads delivery statuses, keeping the error text on a failure', () => {
    const events = parseWebhookPayload(
      envelope({
        metadata,
        statuses: [
          { id: 'wamid.1', status: 'read', timestamp: '1700000000', recipient_id: '1' },
          {
            id: 'wamid.2',
            status: 'failed',
            timestamp: '1700000000',
            recipient_id: '1',
            errors: [{ title: 'Re-engagement message', message: 'Outside the 24 hour window' }],
          },
        ],
      }),
    );
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ kind: 'status', status: 'read' });
    expect(events[1]).toMatchObject({
      status: 'failed',
      errorMessage: 'Outside the 24 hour window',
    });
  });

  it('ignores unknown statuses and non-message fields rather than throwing', () => {
    expect(
      parseWebhookPayload(envelope({ metadata, statuses: [{ id: 'w', status: 'deleted' }] })),
    ).toEqual([]);
    expect(parseWebhookPayload(envelope({ metadata }, 'message_template_status_update'))).toEqual(
      [],
    );
  });

  it('survives junk bodies', () => {
    expect(parseWebhookPayload(null)).toEqual([]);
    expect(parseWebhookPayload({})).toEqual([]);
    expect(parseWebhookPayload({ entry: 'nope' })).toEqual([]);
  });
});
