import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import { createMailbox, SequentialIds, InMemoryAttachmentBlobStore } from '../../src/index';

function setup() {
  const clock = new FakeClock(new Date('2026-06-01T00:00:00.000Z'));
  return createMailbox({ clock, ids: new SequentialIds(), owner: 'me@acme.com' });
}

const bytes = (s: string) => new TextEncoder().encode(s);

describe('mailbox / attachments (SYS-MBX-003)', () => {
  it('blob store gives opaque ids, hashes, and copies bytes out', async () => {
    const store = new InMemoryAttachmentBlobStore();
    const { id, size, sha256 } = await store.put(bytes('hello'), {
      contentType: 'text/plain',
      filename: 'h.txt',
    });
    expect(id).toMatch(/^att_[A-Za-z0-9_-]+$/);
    expect(size).toBe(5);
    expect(sha256).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
    const got = await store.get(id);
    got!.bytes[0] = 0; // mutate the returned copy…
    expect((await store.get(id))!.bytes[0]).toBe('hello'.charCodeAt(0)); // …store is unaffected
  });

  it('stores inbound attachments and finds them via has:attachment', async () => {
    const { service, blobs } = setup();
    const withAtt = await service.receive({
      from: 'ada@partner.com',
      to: ['me@acme.com'],
      subject: 'Mockups',
      body: 'see attached',
      messageIdHeader: 'a1@x',
      attachments: [{ filename: 'm.png', contentType: 'image/png', bytes: bytes('PNGDATA') }],
    });
    await service.receive({
      from: 'sam@acme.com',
      to: ['me@acme.com'],
      subject: 'No files',
      body: 'plain',
      messageIdHeader: 'a2@x',
    });

    expect(withAtt.attachments).toHaveLength(1);
    const stored = await blobs.get(withAtt.attachments![0]!.blobId);
    expect(new TextDecoder().decode(stored!.bytes)).toBe('PNGDATA');

    const results = await service.search('has:attachment');
    expect(results.map((m) => m.id)).toEqual([withAtt.id]);
  });

  it('reply carries hydrated attachment bytes to transport and keeps them on the Sent copy', async () => {
    const { service, outbound, blobs } = setup();
    const original = await service.receive({
      from: 'ada@partner.com',
      to: ['me@acme.com'],
      subject: 'Q',
      body: 'x',
      messageIdHeader: 'o1@x',
    });
    const put = await blobs.put(bytes('REPLYDOC'), {
      contentType: 'application/pdf',
      filename: 'r.pdf',
    });
    const sent = await service.reply(original.id, {
      to: ['ada@partner.com'],
      subject: 'Re: Q',
      body: 'here',
      attachments: [
        {
          id: put.id,
          blobId: put.id,
          filename: 'r.pdf',
          contentType: 'application/pdf',
          size: put.size,
          sha256: put.sha256,
          inline: false,
        },
      ],
    });
    expect(sent.attachments).toHaveLength(1);
    const transmitted = outbound.sent.at(-1)!;
    expect(transmitted.attachments?.[0]?.filename).toBe('r.pdf');
    expect(new TextDecoder().decode(transmitted.attachments![0]!.content)).toBe('REPLYDOC');
  });

  it('sendComposed keeps attachments on the Sent copy and transmits bytes', async () => {
    const { service, outbound, blobs } = setup();
    const put = await blobs.put(bytes('IMG'), { contentType: 'image/png', filename: 'p.png' });
    const sent = await service.sendComposed({
      to: ['a@x.com'],
      subject: 'Hi',
      body: 'b',
      attachments: [
        {
          id: put.id,
          blobId: put.id,
          filename: 'p.png',
          contentType: 'image/png',
          size: put.size,
          sha256: put.sha256,
          inline: true,
        },
      ],
    });
    expect(sent.attachments).toHaveLength(1);
    expect(outbound.sent.at(-1)!.attachments?.[0]?.contentType).toBe('image/png');
  });
});
