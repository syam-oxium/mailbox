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

  it('round-trips an optional owner, and omits it when unset', async () => {
    const store = new InMemoryAttachmentBlobStore();
    const { id: owned } = await store.put(bytes('mine'), {
      contentType: 'image/png',
      filename: 'm.png',
      owner: 'me@acme.com',
    });
    expect((await store.get(owned))!.owner).toBe('me@acme.com');
    const { id: anon } = await store.put(bytes('x'), {
      contentType: 'image/png',
      filename: 'x.png',
    });
    expect((await store.get(anon))!.owner).toBeUndefined();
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

describe('mailbox / inline images embedded as cid on send (SYS-MBX-002)', () => {
  it('embeds an /api/images blob as a cid attachment and rewrites the outbound body, keeping the Sent copy unchanged', async () => {
    const { service, outbound, blobs } = setup();
    const put = await blobs.put(bytes('SIGPNG'), { contentType: 'image/png', filename: 'sig.png' });
    const body = `<p>Hi</p><img src="/api/images/${put.id}" alt="sig">`;

    const sent = await service.sendComposed({ to: ['ext@zoho.com'], subject: 'Hello', body });

    const transmitted = outbound.sent.at(-1)!;
    const inline = transmitted.attachments!;
    expect(inline).toHaveLength(1);
    const cid = inline[0]!.contentId!;
    expect(cid).toMatch(/^img-\d+@mailbox\.local$/);
    expect(inline[0]!.filename).toBe('sig.png');
    expect(inline[0]!.contentType).toBe('image/png');
    expect(inline[0]!.inline).toBe(true);
    expect(new TextDecoder().decode(inline[0]!.content)).toBe('SIGPNG');

    // Outbound body references the image by cid; no more /api/images URL travels externally.
    expect(transmitted.body).toContain(`src="cid:${cid}"`);
    expect(transmitted.body).not.toContain('/api/images/');

    // Stored Sent copy is unchanged — our own webmail keeps rendering /api/images.
    expect(sent.body).toBe(body);
    expect(sent.body).toContain(`/api/images/${put.id}`);
  });

  it('embeds a base64 data: image as a cid attachment', async () => {
    const { service, outbound } = setup();
    const dataUrl = `data:image/gif;base64,${Buffer.from('GIFBYTES').toString('base64')}`;
    const body = `<img src="${dataUrl}">`;

    await service.sendComposed({ to: ['ext@zoho.com'], subject: 'D', body });

    const transmitted = outbound.sent.at(-1)!;
    expect(transmitted.attachments).toHaveLength(1);
    const cid = transmitted.attachments![0]!.contentId!;
    expect(transmitted.attachments![0]!.contentType).toBe('image/gif');
    expect(new TextDecoder().decode(transmitted.attachments![0]!.content)).toBe('GIFBYTES');
    expect(transmitted.body).toBe(`<img src="cid:${cid}">`);
  });

  it('leaves external https images untouched and embeds nothing', async () => {
    const { service, outbound } = setup();
    const body = '<img src="https://cdn.example.com/logo.png">';
    await service.sendComposed({ to: ['ext@zoho.com'], subject: 'X', body });
    const transmitted = outbound.sent.at(-1)!;
    expect(transmitted.attachments ?? []).toHaveLength(0);
    expect(transmitted.body).toBe(body);
  });

  it('leaves the src as-is and embeds nothing when the blob is missing', async () => {
    const { service, outbound } = setup();
    const body = '<img src="/api/images/att_missing">';
    await service.sendComposed({ to: ['ext@zoho.com'], subject: 'M', body });
    const transmitted = outbound.sent.at(-1)!;
    expect(transmitted.attachments ?? []).toHaveLength(0);
    expect(transmitted.body).toBe(body);
  });

  it('embeds inline images on reply too, alongside file attachments', async () => {
    const { service, outbound, blobs } = setup();
    const original = await service.receive({
      from: 'ada@partner.com',
      to: ['me@acme.com'],
      subject: 'Q',
      body: 'x',
      messageIdHeader: 'o1@x',
    });
    const img = await blobs.put(bytes('INLINE'), { contentType: 'image/png', filename: 'i.png' });
    const file = await blobs.put(bytes('DOC'), {
      contentType: 'application/pdf',
      filename: 'r.pdf',
    });

    await service.reply(original.id, {
      to: ['ada@partner.com'],
      subject: 'Re: Q',
      body: `<p>See sig</p><img src="/api/images/${img.id}">`,
      attachments: [
        {
          id: file.id,
          blobId: file.id,
          filename: 'r.pdf',
          contentType: 'application/pdf',
          size: file.size,
          sha256: file.sha256,
          inline: false,
        },
      ],
    });

    const transmitted = outbound.sent.at(-1)!;
    const filenames = transmitted.attachments!.map((a) => a.filename).sort();
    expect(filenames).toEqual(['i.png', 'r.pdf']);
    const inline = transmitted.attachments!.find((a) => a.filename === 'i.png')!;
    expect(inline.contentId).toBeDefined();
    expect(transmitted.body).toContain(`src="cid:${inline.contentId}"`);
  });
});
