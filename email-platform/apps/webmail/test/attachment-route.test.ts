import { describe, it, expect, vi, beforeEach } from 'vitest';

const getActor = vi.fn();
const getMessage = vi.fn();
const blobGet = vi.fn();

vi.mock('@app/lib/session', () => ({ getActor: () => getActor() }));
vi.mock('@app/lib/platform', () => ({
  ensureSeeded: vi.fn(async () => {}),
  platform: {
    repo: { getMessage: (id: string) => getMessage(id) },
    blobs: { get: (id: string) => blobGet(id) },
  },
}));

import { GET } from '@app/app/api/attachments/[messageId]/[attachmentId]/route';

const call = (attachmentId = 'att_x', qs = '', headers?: Record<string, string>) =>
  GET(new Request(`http://localhost/api/attachments/m1/${attachmentId}${qs}`, { headers }), {
    params: Promise.resolve({ messageId: 'm1', attachmentId }),
  });

const png = (contentType = 'image/png', size = 3) => ({
  attachments: [{ id: 'att_x', blobId: 'att_x', contentType, size, filename: 'p.png' }],
});

beforeEach(() => {
  getActor.mockReset();
  getMessage.mockReset();
  blobGet.mockReset();
  getActor.mockReturnValue({ userId: 'me@acme.com', roles: [] });
  blobGet.mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]) });
});

describe('GET /api/attachments/[messageId]/[attachmentId]', () => {
  it('401 when unauthenticated', async () => {
    getActor.mockReturnValue(null);
    expect((await call()).status).toBe(401);
  });

  it('404 for an id outside the opaque-token charset (traversal defense)', async () => {
    expect((await call('..%2Fetc')).status).toBe(404);
  });

  it('404 when the message or attachment is missing', async () => {
    getMessage.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
  });

  it('serves a PNG inline with the security headers', async () => {
    getMessage.mockResolvedValue(png());
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Content-Disposition')).toMatch(/^inline/);
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'none'");
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('forces SVG to download as octet-stream (never inline)', async () => {
    getMessage.mockResolvedValue(png('image/svg+xml'));
    const res = await call();
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment/);
  });

  it('?download=1 forces attachment for an inline-capable type', async () => {
    getMessage.mockResolvedValue(png());
    const res = await call('att_x', '?download=1');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment/);
  });

  it('413 when the attachment exceeds the size cap', async () => {
    getMessage.mockResolvedValue(png('image/png', 26 * 1024 * 1024));
    expect((await call()).status).toBe(413);
  });

  it('previews a PDF inline for an embedded <object> but forces download on top-level navigation', async () => {
    getMessage.mockResolvedValue(png('application/pdf'));
    const embed = await call('att_x', '', { 'Sec-Fetch-Dest': 'object' });
    expect(embed.headers.get('Content-Disposition')).toMatch(/^inline/);
    getMessage.mockResolvedValue(png('application/pdf'));
    const doc = await call('att_x', '', { 'Sec-Fetch-Dest': 'document' });
    expect(doc.headers.get('Content-Disposition')).toMatch(/^attachment/);
  });

  it('normalizes content-type so parameters/casing cannot smuggle SVG inline', async () => {
    getMessage.mockResolvedValue(png('IMAGE/SVG+XML; charset=utf-8'));
    const res = await call();
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment/);
  });
});
