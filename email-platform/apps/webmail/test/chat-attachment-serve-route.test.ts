import { describe, it, expect, vi, beforeEach } from 'vitest';

const getActor = vi.fn();
const getMessageForViewer = vi.fn();
const blobGet = vi.fn();

vi.mock('@app/lib/session', () => ({ getActor: () => getActor() }));
vi.mock('@app/lib/platform', () => ({
  ensureSeeded: vi.fn(async () => {}),
  platform: {
    chat: { getMessageForViewer: (mid: string, email: string) => getMessageForViewer(mid, email) },
    blobs: { get: (id: string) => blobGet(id) },
  },
}));

import { GET } from '@app/app/api/chats/attachments/[messageId]/[attachmentId]/route';

const call = (attachmentId = 'att_x', qs = '', headers?: Record<string, string>) =>
  GET(new Request(`http://localhost/api/chats/attachments/m1/${attachmentId}${qs}`, { headers }), {
    params: Promise.resolve({ messageId: 'm1', attachmentId }),
  });

const msg = (contentType = 'image/png', size = 3) => ({
  attachments: [
    { id: 'att_x', storageKey: 'att_x', contentType, size, filename: 'p.png', kind: 'image' },
  ],
});

beforeEach(() => {
  getActor.mockReset();
  getMessageForViewer.mockReset();
  blobGet.mockReset();
  getActor.mockReturnValue({ email: 'me@acme.com', roles: [] });
  blobGet.mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]) });
});

describe('GET /api/chats/attachments/[messageId]/[attachmentId]', () => {
  it('401 when unauthenticated', async () => {
    getActor.mockReturnValue(null);
    expect((await call()).status).toBe(401);
  });

  it('404 for an id outside the opaque-token charset (traversal defense)', async () => {
    expect((await call('..%2Fetc')).status).toBe(404);
  });

  it('404 when the viewer cannot see the message (getMessageForViewer returns null — never 403)', async () => {
    getMessageForViewer.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(404);
    expect(blobGet).not.toHaveBeenCalled(); // never touches the blob store on an authz miss
  });

  it('resolves the blob key from the STORED message (never the request)', async () => {
    getMessageForViewer.mockResolvedValue(msg());
    await call();
    expect(blobGet).toHaveBeenCalledWith('att_x'); // meta.storageKey, not the URL param
  });

  it('404 for a soft-deleted message — attachment access is revoked, blob never read', async () => {
    getMessageForViewer.mockResolvedValue({ ...msg(), deletedAt: '2026-01-01T00:00:00.000Z' });
    const res = await call();
    expect(res.status).toBe(404);
    expect(blobGet).not.toHaveBeenCalled();
  });

  it('serves a PNG inline with the hardened headers', async () => {
    getMessageForViewer.mockResolvedValue(msg());
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Content-Disposition')).toMatch(/^inline/);
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'none'");
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('serves audio inline (widened vs mail) — voice notes play in place', async () => {
    getMessageForViewer.mockResolvedValue(msg('audio/webm'));
    const res = await call();
    expect(res.headers.get('Content-Type')).toBe('audio/webm');
    expect(res.headers.get('Content-Disposition')).toMatch(/^inline/);
  });

  it('forces SVG to download as octet-stream (never inline)', async () => {
    getMessageForViewer.mockResolvedValue(msg('image/svg+xml'));
    const res = await call();
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment/);
  });

  it('?download=1 forces attachment for an inline-capable type', async () => {
    getMessageForViewer.mockResolvedValue(msg());
    const res = await call('att_x', '?download=1');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment/);
  });

  it('413 when the attachment exceeds the size cap', async () => {
    getMessageForViewer.mockResolvedValue(msg('image/png', 26 * 1024 * 1024));
    expect((await call()).status).toBe(413);
  });
});
