import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebmailGateway } from '../../src/adapters/outbound/webmail-gateway';
import { SubmissionRejectedError } from '../../src/ports/outbound/store';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('WebmailGateway', () => {
  const gateway = new WebmailGateway({ baseUrl: 'http://webmail:3000', secret: 's3cret' });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(responder: (url: string, init: RequestInit) => Response): {
    calls: Array<{ url: string; init: RequestInit }>;
  } {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(responder(url, init));
    });
    return { calls };
  }

  it('sends the shared secret and JSON payloads to the right endpoints', async () => {
    const { calls } = stubFetch(() => jsonResponse(200, { ok: true, email: 'a@b.com' }));
    const resolved = await gateway.verify('A@B.com', 'pw');
    expect(resolved).toBe('a@b.com');
    expect(calls[0]!.url).toBe('http://webmail:3000/api/protocol/auth');
    expect((calls[0]!.init.headers as Record<string, string>)['x-protocol-secret']).toBe('s3cret');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ user: 'A@B.com', pass: 'pw' });
  });

  it('returns null for a rejected login', async () => {
    stubFetch(() => jsonResponse(200, { ok: false }));
    expect(await gateway.verify('a@b.com', 'bad')).toBeNull();
  });

  it('lists the maildrop and drops malformed rows', async () => {
    stubFetch(() =>
      jsonResponse(200, {
        messages: [{ id: 'msg-1', sizeBytes: 42 }, { id: 7 }, { sizeBytes: 'x' }],
      }),
    );
    expect(await gateway.list('a@b.com')).toEqual([{ id: 'msg-1', sizeBytes: 42 }]);
  });

  it('decodes fetched messages from base64 and passes null through', async () => {
    stubFetch(() =>
      jsonResponse(200, { raw: Buffer.from('Subject: hi\r\n\r\nbody').toString('base64') }),
    );
    expect(await gateway.fetch('a@b.com', 'msg-1')).toBe('Subject: hi\r\n\r\nbody');
    vi.unstubAllGlobals();
    stubFetch(() => jsonResponse(200, { raw: null }));
    expect(await gateway.fetch('a@b.com', 'msg-x')).toBeNull();
  });

  it('reports deletions', async () => {
    const { calls } = stubFetch(() => jsonResponse(200, { deleted: 2 }));
    expect(await gateway.deleteMany('a@b.com', ['m1', 'm2'])).toBe(2);
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      email: 'a@b.com',
      ids: ['m1', 'm2'],
    });
  });

  it('maps webmail 4xx submit rejections to SubmissionRejectedError and 5xx to plain errors', async () => {
    const submission = {
      authenticatedUser: 'a@b.com',
      to: ['x@y.com'],
      cc: [],
      bcc: [],
      subject: 's',
      text: 't',
      attachments: [],
    };
    stubFetch(() => new Response('too big', { status: 413 }));
    await expect(gateway.submit(submission)).rejects.toBeInstanceOf(SubmissionRejectedError);
    vi.unstubAllGlobals();
    stubFetch(() => new Response('boom', { status: 500 }));
    await expect(gateway.submit(submission)).rejects.toThrow(/500/);
    vi.unstubAllGlobals();
    stubFetch(() => new Response('unauthorized', { status: 401 }));
    // 401 = the daemon's own secret is wrong — a config problem, NOT a permanent mail rejection.
    await expect(gateway.submit(submission)).rejects.not.toBeInstanceOf(SubmissionRejectedError);
  });

  it('throws (rather than returning empty) when webmail is unreachable for reads', async () => {
    stubFetch(() => new Response('bad gateway', { status: 502 }));
    await expect(gateway.list('a@b.com')).rejects.toThrow(/502/);
    await expect(gateway.verify('a@b.com', 'pw')).rejects.toThrow(/502/);
  });
});
