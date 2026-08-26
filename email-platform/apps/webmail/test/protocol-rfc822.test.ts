import { describe, expect, it } from 'vitest';
import { InMemoryAttachmentBlobStore, type StoredMessage } from '@email-platform/mailbox';
import { synthesizeRfc822 } from '@app/lib/protocol-rfc822';

function storedMessage(overrides: Partial<StoredMessage> = {}): StoredMessage {
  return {
    id: 'msg-11111111-2222-3333-4444-555555555555',
    threadId: 'thread-1',
    folder: 'Inbox',
    from: 'sender@example.com',
    to: ['me@acme.com'],
    subject: 'Quarterly report',
    snippet: 'hello',
    body: 'plain text body',
    receivedAt: '2026-08-20T10:00:00.000Z',
    read: false,
    starred: false,
    labelIds: [],
    messageIdHeader: 'abc-123@example.com',
    references: [],
    ...overrides,
  };
}

describe('synthesizeRfc822', () => {
  it('is byte-for-byte deterministic across builds', async () => {
    const blobs = new InMemoryAttachmentBlobStore();
    const put = await blobs.put(new TextEncoder().encode('attachment-bytes'), {
      contentType: 'text/plain',
      filename: 'notes.txt',
    });
    const msg = storedMessage({
      body: '<p>Hello <b>world</b></p>',
      attachments: [
        {
          id: put.id,
          blobId: put.id,
          filename: 'notes.txt',
          contentType: 'text/plain',
          size: put.size,
          inline: false,
          sha256: put.sha256,
        },
      ],
    });
    const first = await synthesizeRfc822(msg, blobs);
    const second = await synthesizeRfc822(msg, blobs);
    expect(first.equals(second)).toBe(true);
  });

  it('emits threading and identity headers from stored fields', async () => {
    const blobs = new InMemoryAttachmentBlobStore();
    const raw = (
      await synthesizeRfc822(
        storedMessage({ references: ['root@example.com', 'parent@example.com'] }),
        blobs,
      )
    ).toString('utf8');
    expect(raw).toContain('Message-ID: <abc-123@example.com>');
    expect(raw).toContain('From: sender@example.com');
    expect(raw).toContain('To: me@acme.com');
    expect(raw).toContain('Subject: Quarterly report');
    expect(raw).toContain('In-Reply-To: <parent@example.com>');
    expect(raw).toContain('References: <root@example.com> <parent@example.com>');
    expect(raw).toContain('Date: Thu, 20 Aug 2026 10:00:00 +0000');
    expect(raw).toContain('plain text body');
  });

  it('builds multipart/alternative for HTML bodies with a text fallback', async () => {
    const raw = (
      await synthesizeRfc822(
        storedMessage({ body: '<p>Hello <b>world</b></p>' }),
        new InMemoryAttachmentBlobStore(),
      )
    ).toString('utf8');
    expect(raw).toContain('multipart/alternative');
    expect(raw).toContain('text/plain');
    expect(raw).toContain('text/html');
    expect(raw).toContain('Hello world');
  });

  it('includes attachment bytes and survives a missing blob', async () => {
    const blobs = new InMemoryAttachmentBlobStore();
    const put = await blobs.put(Buffer.from([1, 2, 3, 4]), {
      contentType: 'application/octet-stream',
      filename: 'data.bin',
    });
    const msg = storedMessage({
      attachments: [
        {
          id: put.id,
          blobId: put.id,
          filename: 'data.bin',
          contentType: 'application/octet-stream',
          size: put.size,
          inline: false,
          sha256: put.sha256,
        },
        {
          id: 'att_gone',
          blobId: 'att_gone',
          filename: 'gone.bin',
          contentType: 'application/octet-stream',
          size: 4,
          inline: false,
          sha256: 'x',
        },
      ],
    });
    const raw = (await synthesizeRfc822(msg, blobs)).toString('utf8');
    expect(raw).toContain('filename=data.bin');
    expect(raw).toContain(Buffer.from([1, 2, 3, 4]).toString('base64'));
    expect(raw).not.toContain('gone.bin');
  });
});
