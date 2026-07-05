// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getActor = vi.fn();
const blobPut = vi.fn();

vi.mock('@app/lib/session', () => ({ getActor: () => getActor() }));
vi.mock('@app/lib/platform', () => ({
  ensureSeeded: vi.fn(async () => {}),
  platform: {
    blobs: { put: (bytes: Uint8Array, meta: unknown) => blobPut(bytes, meta) },
  },
}));

import { POST } from '@app/app/api/images/route';

const postFile = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return POST(new Request('http://localhost/api/images', { method: 'POST', body: form }));
};

const postJson = (body: unknown) =>
  POST(
    new Request('http://localhost/api/images', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  getActor.mockReset();
  blobPut.mockReset();
  getActor.mockReturnValue({ userId: 'me@acme.com', email: 'me@acme.com', roles: [] });
  blobPut.mockResolvedValue({ id: 'att_img1', size: 3, sha256: 'abc' });
});

describe('POST /api/images', () => {
  it('401 when unauthenticated', async () => {
    getActor.mockReturnValue(null);
    const res = await postFile(
      new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' }),
    );
    expect(res.status).toBe(401);
    expect(blobPut).not.toHaveBeenCalled();
  });

  it('stores a valid PNG and returns its serving URL', async () => {
    const res = await postFile(
      new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' }),
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({ url: '/api/images/att_img1', id: 'att_img1' });
    expect(blobPut).toHaveBeenCalledOnce();
    // Binds the blob to its uploader so the serve route can enforce per-user isolation.
    expect(blobPut.mock.calls[0][1]).toMatchObject({
      contentType: 'image/png',
      owner: 'me@acme.com',
    });
  });

  it('binds a normalized owner (trims + lowercases the actor email)', async () => {
    getActor.mockReturnValue({ userId: 'me@acme.com', email: '  Me@Acme.com ', roles: [] });
    const res = await postFile(
      new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' }),
    );
    expect(res.status).toBe(201);
    expect(blobPut.mock.calls[0][1]).toMatchObject({ owner: 'me@acme.com' });
  });

  it('415 for a disallowed type (SVG rejected)', async () => {
    const res = await postFile(new File([new Uint8Array([1])], 'a.svg', { type: 'image/svg+xml' }));
    expect(res.status).toBe(415);
    expect(blobPut).not.toHaveBeenCalled();
  });

  it('415 for a non-image type', async () => {
    const res = await postFile(new File([new Uint8Array([1])], 'a.txt', { type: 'text/plain' }));
    expect(res.status).toBe(415);
  });

  it('413 when the file exceeds the 5MB cap', async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    const res = await postFile(new File([big], 'big.png', { type: 'image/png' }));
    expect(res.status).toBe(413);
    expect(blobPut).not.toHaveBeenCalled();
  });

  it('400 when no file field is present', async () => {
    const form = new FormData();
    const res = await POST(
      new Request('http://localhost/api/images', { method: 'POST', body: form }),
    );
    expect(res.status).toBe(400);
  });

  it('accepts a JSON data URL and stores its decoded bytes', async () => {
    const res = await postJson({ dataUrl: 'data:image/png;base64,iVBORw0KGgo=' });
    expect(res.status).toBe(201);
    expect(blobPut).toHaveBeenCalledOnce();
    expect(blobPut.mock.calls[0][1]).toMatchObject({ contentType: 'image/png' });
  });

  it('415 for a JSON data URL with a disallowed type', async () => {
    const res = await postJson({ dataUrl: 'data:image/svg+xml;base64,AAAA' });
    expect(res.status).toBe(415);
  });

  it('400 for a JSON body missing dataUrl', async () => {
    const res = await postJson({ nope: true });
    expect(res.status).toBe(400);
  });
});
