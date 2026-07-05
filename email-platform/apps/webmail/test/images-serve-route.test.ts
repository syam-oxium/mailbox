import { describe, it, expect, vi, beforeEach } from 'vitest';

const getActor = vi.fn();
const blobGet = vi.fn();

vi.mock('@app/lib/session', () => ({ getActor: () => getActor() }));
vi.mock('@app/lib/platform', () => ({
  ensureSeeded: vi.fn(async () => {}),
  platform: {
    blobs: { get: (id: string) => blobGet(id) },
  },
}));

import { GET } from '@app/app/api/images/[id]/route';

const call = (id = 'att_img1') =>
  GET(new Request(`http://localhost/api/images/${id}`), { params: { id } });

beforeEach(() => {
  getActor.mockReset();
  blobGet.mockReset();
  // The signed-in actor owns the blob returned by default, so the happy path serves.
  getActor.mockReturnValue({ userId: 'me@acme.com', email: 'me@acme.com', roles: [] });
  blobGet.mockResolvedValue({
    bytes: new Uint8Array([1, 2, 3]),
    contentType: 'image/png',
    filename: 'a.png',
    size: 3,
    owner: 'me@acme.com',
  });
});

describe('GET /api/images/[id]', () => {
  it('401 when unauthenticated', async () => {
    getActor.mockReturnValue(null);
    expect((await call()).status).toBe(401);
  });

  it('404 for an id outside the opaque-token charset', async () => {
    expect((await call('..%2Fetc')).status).toBe(404);
  });

  it('404 when the blob is missing', async () => {
    blobGet.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
  });

  it('serves a PNG inline with strict content-sniffing headers when the actor owns it', async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Content-Disposition')).toBe('inline');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'none'");
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  // BOLA guard: a blob owned by a DIFFERENT user is indistinguishable from "not found".
  it('404 when the blob belongs to another user', async () => {
    blobGet.mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: 'image/png',
      filename: 'a.png',
      size: 3,
      owner: 'someone-else@acme.com',
    });
    expect((await call()).status).toBe(404);
  });

  // Legacy / mail / calendar / chat blobs carry NO owner and must never be served by this route.
  it('404 when the blob has no owner (legacy or a non-editor blob sharing the store)', async () => {
    blobGet.mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: 'image/png',
      filename: 'a.png',
      size: 3,
    });
    expect((await call()).status).toBe(404);
  });

  // Owner comparison is case/whitespace-insensitive so a session email that differs only in casing
  // still resolves to the user's own image.
  it('serves when owner matches the actor after normalization (casing)', async () => {
    getActor.mockReturnValue({ userId: 'me@acme.com', email: 'Me@Acme.com', roles: [] });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
  });

  it('404s a stored non-image type (never echoes it) — SVG rejected', async () => {
    blobGet.mockResolvedValue({
      bytes: new Uint8Array([1]),
      contentType: 'image/svg+xml',
      filename: 'a.svg',
      size: 1,
      owner: 'me@acme.com',
    });
    expect((await call()).status).toBe(404);
  });

  it('normalizes the stored content-type (parameters/casing) before allowlisting', async () => {
    blobGet.mockResolvedValue({
      bytes: new Uint8Array([1]),
      contentType: 'IMAGE/PNG; charset=utf-8',
      filename: 'a.png',
      size: 1,
      owner: 'me@acme.com',
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
  });
});
