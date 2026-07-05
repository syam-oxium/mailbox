// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getActor = vi.fn();
const blobGet = vi.fn();

vi.mock('@app/lib/session', () => ({ getActor: () => getActor() }));
vi.mock('@app/lib/platform', () => ({
  ensureSecuritySeeded: vi.fn(async () => {}),
  platform: {
    blobs: { get: (id: string) => blobGet(id) },
  },
}));

import { GET } from '@app/app/api/images/[id]/route';

const call = (id = 'att_img1') =>
  GET(new Request(`http://localhost/api/images/${id}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  getActor.mockReset();
  blobGet.mockReset();
  getActor.mockReturnValue({ userId: 'admin@acme.com', roles: [] });
  blobGet.mockResolvedValue({
    bytes: new Uint8Array([1, 2, 3]),
    contentType: 'image/png',
    filename: 'a.png',
    size: 3,
  });
});

describe('GET /api/images/[id] (admin console)', () => {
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

  it('serves a PNG inline with strict content-sniffing headers', async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Content-Disposition')).toBe('inline');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'none'");
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('404s a stored non-image type (never echoes it) — SVG rejected', async () => {
    blobGet.mockResolvedValue({
      bytes: new Uint8Array([1]),
      contentType: 'image/svg+xml',
      filename: 'a.svg',
      size: 1,
    });
    expect((await call()).status).toBe(404);
  });

  it('normalizes the stored content-type (parameters/casing) before allowlisting', async () => {
    blobGet.mockResolvedValue({
      bytes: new Uint8Array([1]),
      contentType: 'IMAGE/PNG; charset=utf-8',
      filename: 'a.png',
      size: 1,
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
  });
});
