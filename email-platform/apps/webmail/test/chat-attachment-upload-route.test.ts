// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getActor = vi.fn();
const getConversation = vi.fn();
const blobPut = vi.fn();

vi.mock('@app/lib/session', () => ({ getActor: () => getActor() }));
vi.mock('@app/lib/platform', () => ({
  ensureSeeded: vi.fn(async () => {}),
  platform: {
    chat: { getConversation: (id: string) => getConversation(id) },
    blobs: { put: (bytes: Uint8Array, meta: unknown) => blobPut(bytes, meta) },
  },
}));

import { POST } from '@app/app/api/chats/attachments/route';
import { verifyUploadToken } from '@app/lib/chat-upload-token';

const PUBLIC_CHANNEL = {
  id: 'c1',
  kind: 'channel',
  memberEmails: [],
  visibility: 'public',
  createdAt: 't',
};

function upload(
  opts: { conversationId?: string; file?: File | null; type?: string; bytes?: Uint8Array } = {},
): Promise<Response> {
  const form = new FormData();
  if (opts.conversationId !== null) form.set('conversationId', opts.conversationId ?? 'c1');
  const part = (opts.bytes ?? new Uint8Array([1, 2, 3])) as BlobPart;
  const file =
    opts.file === null
      ? undefined
      : (opts.file ?? new File([part], 'p.png', { type: opts.type ?? 'image/png' }));
  if (file) form.set('file', file);
  return POST(
    new Request('http://localhost/api/chats/attachments', { method: 'POST', body: form }),
  );
}

beforeEach(() => {
  getActor.mockReset();
  getConversation.mockReset();
  blobPut.mockReset();
  getActor.mockReturnValue({ email: 'me@acme.com', roles: [] });
  getConversation.mockResolvedValue(PUBLIC_CHANNEL);
  blobPut.mockResolvedValue({ id: 'att_minted', size: 3, sha256: 'deadbeef' });
});

describe('POST /api/chats/attachments (secure upload)', () => {
  it('401 when unauthenticated', async () => {
    getActor.mockReturnValue(null);
    expect((await upload()).status).toBe(401);
  });

  it('400 when conversationId is missing', async () => {
    expect((await upload({ conversationId: null as unknown as undefined })).status).toBe(400);
  });

  it('404 when the uploader cannot see the conversation (ownership binding)', async () => {
    getConversation.mockResolvedValue(null);
    const res = await upload();
    expect(res.status).toBe(404);
    expect(blobPut).not.toHaveBeenCalled();
  });

  it('415 for a disallowed content-type (SVG excluded)', async () => {
    expect((await upload({ type: 'image/svg+xml' })).status).toBe(415);
  });

  it('413 when the file exceeds its category cap', async () => {
    const big = new Uint8Array(11 * 1024 * 1024); // image cap is 10 MB
    expect((await upload({ bytes: big })).status).toBe(413);
  });

  it('400 for an empty file', async () => {
    expect((await upload({ bytes: new Uint8Array(0) })).status).toBe(400);
  });

  it('mints the blob key server-side and returns a signed token bound to (conversation, uploader)', async () => {
    const res = await upload();
    expect(res.status).toBe(201);
    const body = (await res.json()) as { token: string; kind: string; contentType: string };
    expect(body.kind).toBe('image');
    expect(body.contentType).toBe('image/png');
    // The client gets NO raw storageKey — only an opaque token. Its verified claims carry the minted key.
    expect(body).not.toHaveProperty('storageKey');
    const claims = verifyUploadToken(body.token, Date.now());
    expect(claims?.storageKey).toBe('att_minted'); // the SERVER-minted key, never a client value
    expect(claims?.conversationId).toBe('c1');
    expect(claims?.uploader).toBe('me@acme.com');
  });
});
