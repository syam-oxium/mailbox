// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createInboundSecurity } from '@email-platform/inbound-security';
import { InMemoryAttachmentBlobStore } from '@email-platform/mailbox';

/** Real in-memory quarantine ownership + a recording mailbox layer behind the platform mock. */
const state = {
  quarantine: null as unknown as ReturnType<typeof createInboundSecurity>,
  blobs: new InMemoryAttachmentBlobStore(),
  received: [] as Array<{ mailbox: string; from: string; subject: string; attachments: number }>,
};

vi.mock('@app/lib/platform', () => ({
  ensureSeeded: vi.fn(async () => {}),
  platform: {
    get quarantine() {
      return {
        service: state.quarantine.service,
        store: state.quarantine.store,
        blobs: state.blobs,
      };
    },
    identity: {
      service: {
        listUsers: async () => [
          { email: 'me@acme.com', status: 'active', roles: ['user'] },
          { email: 'admin@acme.com', status: 'active', roles: ['super_admin'] },
        ],
      },
    },
  },
  mailboxFor: (email: string) => ({
    service: {
      receive: async (m: { from: string; subject: string; attachments?: unknown[] }) => {
        state.received.push({
          mailbox: email,
          from: m.from,
          subject: m.subject,
          attachments: m.attachments?.length ?? 0,
        });
      },
    },
  }),
}));

import { POST as inboundPost } from '@app/app/api/inbound/route';
import { GET as quarantineGet, POST as quarantinePost } from '@app/app/api/quarantine/route';

const SECRET = 'test-inbound-secret';

const quarantinedPayload = () => ({
  from: 'spoof@bank.example',
  to: ['me@acme.com'],
  subject: 'Urgent wire',
  body: 'Please wire funds',
  messageIdHeader: 'held-1@mx',
  references: [],
  attachments: [
    {
      filename: 'invoice.pdf',
      contentType: 'application/pdf',
      contentBase64: Buffer.from('PDFBYTES').toString('base64'),
      sizeBytes: 8,
      sha256: 'x',
      inline: false,
    },
  ],
  disposition: 'quarantine',
  reasons: ['auth:dmarc-fail'],
});

const post = (url: string, body: unknown, secret = SECRET) =>
  new Request(`http://localhost${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-inbound-secret': secret },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  process.env.INBOUND_SECRET = SECRET;
  state.quarantine = createInboundSecurity({
    rosterProvider: async () => ({ reviewers: ['admin@acme.com'] }),
  });
  state.blobs = new InMemoryAttachmentBlobStore();
  state.received = [];
});

describe('/api/inbound quarantine retention', () => {
  it('retains a quarantined envelope (entry + content blob) and files nothing', async () => {
    const res = await inboundPost(post('/api/inbound', quarantinedPayload()));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { quarantined: boolean; id: string };
    expect(body.quarantined).toBe(true);
    expect(state.received).toHaveLength(0); // withheld, not delivered

    const entries = await state.quarantine.service.listQuarantine();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.from).toBe('spoof@bank.example');
    expect(entries[0]?.subject).toBe('Urgent wire');
    expect(entries[0]?.reason).toContain('dmarc');
    expect(entries[0]?.contentRef).toBeTruthy();
    const blob = await state.blobs.get(entries[0]!.contentRef!);
    expect(blob).not.toBeNull(); // content genuinely retained
  });

  it('still rejects malformed base64 in a quarantined payload', async () => {
    const bad = quarantinedPayload();
    bad.attachments[0]!.contentBase64 = '!!!not-base64!!!';
    const res = await inboundPost(post('/api/inbound', bad));
    expect(res.status).toBe(400);
    expect(await state.quarantine.service.listQuarantine()).toHaveLength(0);
  });
});

describe('/api/quarantine review API', () => {
  it('requires the shared secret', async () => {
    expect((await quarantineGet(new Request('http://localhost/api/quarantine'))).status).toBe(401);
    expect(
      (
        await quarantinePost(
          post('/api/quarantine', { action: 'release', id: 'x', reviewer: 'a' }, 'wrong'),
        )
      ).status,
    ).toBe(401);
  });

  it('lists entries with ISO dates and no contentRef', async () => {
    await inboundPost(post('/api/inbound', quarantinedPayload()));
    const res = await quarantineGet(
      new Request('http://localhost/api/quarantine', {
        headers: { 'x-inbound-secret': SECRET },
      }),
    );
    const body = (await res.json()) as { entries: Array<Record<string, unknown>> };
    expect(body.entries).toHaveLength(1);
    expect(typeof body.entries[0]?.quarantinedAt).toBe('string');
    expect(body.entries[0]?.hasContent).toBe(true);
    expect('contentRef' in body.entries[0]!).toBe(false);
  });

  it('release by a rostered admin RE-DELIVERS the retained message', async () => {
    await inboundPost(post('/api/inbound', quarantinedPayload()));
    const [entry] = await state.quarantine.service.listQuarantine();
    const res = await quarantinePost(
      post('/api/quarantine', {
        action: 'release',
        id: entry!.id,
        reviewer: 'admin@acme.com',
        note: 'false positive',
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; delivered: number };
    expect(body.ok).toBe(true);
    expect(body.delivered).toBe(1);
    // The mail actually reached the recipient's mailbox, attachment intact.
    expect(state.received).toEqual([
      {
        mailbox: 'me@acme.com',
        from: 'spoof@bank.example',
        subject: 'Urgent wire',
        attachments: 1,
      },
    ]);
    const [after] = await state.quarantine.service.listQuarantine();
    expect(after?.state).toBe('released');
    expect(after?.reviewedBy).toBe('admin@acme.com');
  });

  it('a non-rostered reviewer is refused (403) and the entry stays pending', async () => {
    await inboundPost(post('/api/inbound', quarantinedPayload()));
    const [entry] = await state.quarantine.service.listQuarantine();
    const res = await quarantinePost(
      post('/api/quarantine', { action: 'release', id: entry!.id, reviewer: 'user@acme.com' }),
    );
    expect(res.status).toBe(403);
    expect(state.received).toHaveLength(0);
    const [after] = await state.quarantine.service.listQuarantine();
    expect(after?.state).toBe('pending_review');
  });

  it('deny marks the entry without delivering anything', async () => {
    await inboundPost(post('/api/inbound', quarantinedPayload()));
    const [entry] = await state.quarantine.service.listQuarantine();
    const res = await quarantinePost(
      post('/api/quarantine', { action: 'deny', id: entry!.id, reviewer: 'admin@acme.com' }),
    );
    expect(res.status).toBe(200);
    expect(state.received).toHaveLength(0);
    const [after] = await state.quarantine.service.listQuarantine();
    expect(after?.state).toBe('denied');
  });

  it('a failed re-delivery reverts the entry to pending so the release can be retried', async () => {
    await inboundPost(post('/api/inbound', quarantinedPayload()));
    const [entry] = await state.quarantine.service.listQuarantine();
    // Sabotage: delete the retained content so re-delivery cannot happen.
    await state.blobs.delete(entry!.contentRef!);
    const res = await quarantinePost(
      post('/api/quarantine', { action: 'release', id: entry!.id, reviewer: 'admin@acme.com' }),
    );
    expect(res.status).toBe(502);
    const [after] = await state.quarantine.service.listQuarantine();
    expect(after?.state).toBe('pending_review'); // reverted — retry stays possible
  });

  it('unknown ids 404 and double review 409', async () => {
    await inboundPost(post('/api/inbound', quarantinedPayload()));
    const [entry] = await state.quarantine.service.listQuarantine();
    await quarantinePost(
      post('/api/quarantine', { action: 'deny', id: entry!.id, reviewer: 'admin@acme.com' }),
    );
    expect(
      (
        await quarantinePost(
          post('/api/quarantine', { action: 'deny', id: entry!.id, reviewer: 'admin@acme.com' }),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await quarantinePost(
          post('/api/quarantine', { action: 'release', id: 'nope', reviewer: 'admin@acme.com' }),
        )
      ).status,
    ).toBe(404);
  });
});
