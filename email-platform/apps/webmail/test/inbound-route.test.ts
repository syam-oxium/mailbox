import { describe, it, expect, vi, beforeEach } from 'vitest';

const listUsers = vi.fn();
const receive = vi.fn();

vi.mock('@app/lib/platform', () => ({
  platform: { identity: { service: { listUsers: () => listUsers() } } },
  mailboxFor: () => ({ service: { receive: (d: unknown) => receive(d) } }),
}));

import { POST } from '@app/app/api/inbound/route';

const SECRET = 'shh';

function req(body: unknown, secret: string | null = SECRET): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (secret !== null) headers['x-inbound-secret'] = secret;
  return new Request('http://localhost/api/inbound', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

const b64 = (s: string) => Buffer.from(s).toString('base64');

beforeEach(() => {
  listUsers.mockReset();
  receive.mockReset();
  receive.mockResolvedValue({});
  listUsers.mockResolvedValue([{ email: 'me@acme.com', status: 'active' }]);
  process.env.INBOUND_SECRET = SECRET;
});

describe('POST /api/inbound (attachment delivery)', () => {
  it('401 without the shared secret', async () => {
    expect((await POST(req({}, null))).status).toBe(401);
  });

  it('decodes base64 attachments and files them via receive()', async () => {
    const res = await POST(
      req({
        from: 'ada@partner.com',
        to: ['me@acme.com'],
        subject: 'Mockups',
        body: 'see attached',
        messageIdHeader: 'a1@x',
        attachments: [
          { filename: 'm.png', contentType: 'image/png', contentBase64: b64('PNGDATA') },
        ],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ delivered: 1 });
    expect(receive).toHaveBeenCalledTimes(1);
    const delivery = receive.mock.calls[0]![0] as {
      attachments?: Array<{ filename: string; contentType: string; bytes: Uint8Array }>;
    };
    expect(delivery.attachments).toHaveLength(1);
    expect(delivery.attachments![0]!.filename).toBe('m.png');
    expect(delivery.attachments![0]!.contentType).toBe('image/png');
    expect(new TextDecoder().decode(delivery.attachments![0]!.bytes)).toBe('PNGDATA');
  });

  it('files a plain message (no attachments key) unchanged', async () => {
    const res = await POST(req({ from: 'a@x.com', to: ['me@acme.com'], subject: 'hi', body: 'b' }));
    expect(res.status).toBe(200);
    const delivery = receive.mock.calls[0]![0] as { attachments?: unknown };
    expect(delivery.attachments).toBeUndefined();
  });

  it('forwards References so replies thread instead of subject-guessing', async () => {
    await POST(
      req({
        from: 'a@x.com',
        to: ['me@acme.com'],
        subject: 'Re: hi',
        body: 'b',
        messageIdHeader: 'r2@x',
        references: ['r1@x', '  ', 'r0@x'],
      }),
    );
    const delivery = receive.mock.calls[0]![0] as { references?: string[] };
    expect(delivery.references).toEqual(['r1@x', 'r0@x']);
  });

  it('omits references when none are supplied', async () => {
    await POST(req({ from: 'a@x.com', to: ['me@acme.com'], subject: 'hi', body: 'b' }));
    const delivery = receive.mock.calls[0]![0] as { references?: unknown };
    expect(delivery.references).toBeUndefined();
  });

  it('413 when the decoded attachment total exceeds the cap', async () => {
    const huge = 'A'.repeat(31 * 1024 * 1024);
    const res = await POST(
      req({
        from: 'a@x.com',
        to: ['me@acme.com'],
        subject: 'big',
        body: 'b',
        attachments: [
          {
            filename: 'big.bin',
            contentType: 'application/octet-stream',
            contentBase64: b64(huge),
          },
        ],
      }),
    );
    expect(res.status).toBe(413);
    expect(receive).not.toHaveBeenCalled();
  });

  it('400 on malformed base64', async () => {
    const res = await POST(
      req({
        from: 'a@x.com',
        to: ['me@acme.com'],
        subject: 'bad',
        body: 'b',
        attachments: [
          { filename: 'x', contentType: 'text/plain', contentBase64: '!!!not base64!!!' },
        ],
      }),
    );
    expect(res.status).toBe(400);
    expect(receive).not.toHaveBeenCalled();
  });
});
