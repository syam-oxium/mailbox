import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseICalendar } from '@email-platform/calendar';
import { verifyUploadToken } from '@app/lib/chat-upload-token';

// ── Mock the composition root: just the pieces createEventAttachmentAction touches. ──────────────
const actor = vi.fn();
const getConversationFn = vi.fn();
const putFn = vi.fn();

vi.mock('@app/lib/session', () => ({ getActor: () => actor() }));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('@app/lib/platform', () => ({
  platform: {
    owner: 'me@acme.com',
    chat: { getConversation: (...a: unknown[]) => getConversationFn(...a) },
    blobs: { put: (...a: unknown[]) => putFn(...a) },
  },
}));

import { createEventAttachmentAction } from '@app/app/mail/chats/actions';

/** A public channel — real `canSee` returns true for any viewer, so the action is authorized. */
const PUBLIC_CHANNEL = {
  id: 'c1',
  kind: 'channel',
  visibility: 'public',
  memberEmails: [],
  createdBy: '',
  name: 'general',
};

const VALID = {
  title: 'Roadmap review',
  startIso: '2026-07-10T09:00:00.000Z',
  endIso: '2026-07-10T10:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  actor.mockReturnValue({ email: 'me@acme.com' });
  getConversationFn.mockResolvedValue(PUBLIC_CHANNEL);
  // Capture the stored bytes; return a minted key + size like the real blob store.
  putFn.mockImplementation((bytes: Uint8Array) => ({
    id: 'att_evt123',
    size: bytes.byteLength,
    sha256: 'a'.repeat(64),
  }));
});

describe('createEventAttachmentAction', () => {
  it('stores a parseable .ics and returns a token bound to the conversation + uploader', async () => {
    const result = await createEventAttachmentAction('c1', VALID);

    expect(result.ok).toBe(true);
    expect(result.contentType).toBe('text/calendar');
    expect(result.size).toBeGreaterThan(0);

    // The bytes handed to the blob store parse as our VEVENT.
    const storedBytes = putFn.mock.calls[0]![0] as Uint8Array;
    const { event, method } = parseICalendar(new TextDecoder().decode(storedBytes));
    expect(method).toBe('REQUEST');
    expect(event.summary).toBe('Roadmap review');
    expect(event.organizer).toBe('me@acme.com');

    // The client is handed ONLY a token; it binds the minted key to (conversation, uploader).
    const claims = verifyUploadToken(result.token!, Date.now());
    expect(claims).toMatchObject({
      storageKey: 'att_evt123',
      conversationId: 'c1',
      uploader: 'me@acme.com',
      contentType: 'text/calendar',
    });
  });

  it('rejects an end before the start without storing anything', async () => {
    const result = await createEventAttachmentAction('c1', {
      ...VALID,
      startIso: '2026-07-10T10:00:00.000Z',
      endIso: '2026-07-10T09:00:00.000Z',
    });
    expect(result.ok).toBe(false);
    expect(putFn).not.toHaveBeenCalled();
  });

  it('rejects an unsafe location link without storing anything', async () => {
    const result = await createEventAttachmentAction('c1', {
      ...VALID,
      location: 'javascript:alert(1)',
    });
    expect(result.ok).toBe(false);
    expect(putFn).not.toHaveBeenCalled();
  });

  it('404-style rejects (no existence leak) when the creator cannot see the conversation', async () => {
    getConversationFn.mockResolvedValue(null);
    const result = await createEventAttachmentAction('c1', VALID);
    expect(result.ok).toBe(false);
    expect(result.token).toBeUndefined();
    expect(putFn).not.toHaveBeenCalled();
  });

  it('requires a signed-in actor', async () => {
    actor.mockReturnValue(null);
    const result = await createEventAttachmentAction('c1', VALID);
    expect(result.ok).toBe(false);
    expect(putFn).not.toHaveBeenCalled();
  });
});
