import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mock the composition root: a stubbed chat service + identity roster + owner. ─────────────────
const actor = vi.fn();
const owner = 'me@acme.com';
const addReactionFn = vi.fn();
const renameChannelFn = vi.fn();
const setStarredFn = vi.fn();
const markReadFn = vi.fn();
const setTypingFn = vi.fn();
const listUsersFn = vi.fn();

vi.mock('@app/lib/session', () => ({
  getActor: () => actor(),
}));

vi.mock('@app/lib/platform', () => ({
  platform: {
    owner: 'me@acme.com',
    identity: { service: { listUsers: () => listUsersFn() } },
    chat: {
      addReaction: (...args: unknown[]) => addReactionFn(...args),
      renameChannel: (...args: unknown[]) => renameChannelFn(...args),
      setStarred: (...args: unknown[]) => setStarredFn(...args),
      markRead: (...args: unknown[]) => markReadFn(...args),
      setTyping: (...args: unknown[]) => setTypingFn(...args),
    },
  },
}));

// revalidatePath is a no-op in tests (it throws outside a request scope otherwise).
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

import {
  addReaction,
  renameChannel,
  setStarred,
  markReadAction,
  setTypingAction,
} from '@app/app/mail/chats/actions';

const signedIn = { userId: 'u1', email: owner, roles: [], phishingResistant: true };

beforeEach(() => {
  actor.mockReset();
  addReactionFn.mockReset();
  renameChannelFn.mockReset();
  setStarredFn.mockReset();
  markReadFn.mockReset();
  setTypingFn.mockReset();
  listUsersFn.mockReset();
  actor.mockReturnValue(signedIn);
  listUsersFn.mockResolvedValue([{ email: owner }]);
});

describe('chat server actions', () => {
  describe('addReaction', () => {
    it('reacts as the signed-in owner and returns ok', async () => {
      addReactionFn.mockResolvedValue({ id: 'msg1' });
      const res = await addReaction('channel:general', 'msg1', ':tada:');
      expect(res).toEqual({ ok: true });
      // Sender is ALWAYS the server-resolved owner — never client-supplied.
      expect(addReactionFn).toHaveBeenCalledWith('channel:general', 'msg1', ':tada:', owner);
    });

    it('is auth-gated: unauthenticated returns { ok: false } and never calls the service', async () => {
      actor.mockReturnValue(null);
      const res = await addReaction('channel:general', 'msg1', ':tada:');
      expect(res.ok).toBe(false);
      expect(addReactionFn).not.toHaveBeenCalled();
    });

    it('surfaces the service error message on failure', async () => {
      addReactionFn.mockRejectedValue(new Error('not a member of this conversation'));
      const res = await addReaction('dm:a|b', 'msg9', ':tada:');
      expect(res).toEqual({ ok: false, message: 'not a member of this conversation' });
    });
  });

  describe('renameChannel', () => {
    it('renames as the owner and returns ok', async () => {
      renameChannelFn.mockResolvedValue({ id: 'channel:general', name: 'ops' });
      const res = await renameChannel('channel:general', 'ops');
      expect(res).toEqual({ ok: true });
      expect(renameChannelFn).toHaveBeenCalledWith('channel:general', 'ops', owner);
    });

    it('is auth-gated', async () => {
      actor.mockReturnValue(null);
      const res = await renameChannel('channel:general', 'ops');
      expect(res.ok).toBe(false);
      expect(renameChannelFn).not.toHaveBeenCalled();
    });
  });

  describe('setStarred', () => {
    it('stars the conversation for the owner and returns ok', async () => {
      setStarredFn.mockResolvedValue({ userEmail: owner, conversationId: 'channel:general' });
      const res = await setStarred('channel:general', true);
      expect(res).toEqual({ ok: true });
      expect(setStarredFn).toHaveBeenCalledWith('channel:general', owner, true);
    });

    it('is auth-gated', async () => {
      actor.mockReturnValue(null);
      const res = await setStarred('channel:general', true);
      expect(res.ok).toBe(false);
      expect(setStarredFn).not.toHaveBeenCalled();
    });
  });

  describe('markReadAction', () => {
    it('advances the read cursor for the owner and returns ok', async () => {
      markReadFn.mockResolvedValue({ userEmail: owner, conversationId: 'channel:general' });
      const res = await markReadAction('channel:general', 'msg7');
      expect(res).toEqual({ ok: true });
      // Actor is ALWAYS the server-resolved owner; the optional upToMessageId is forwarded.
      expect(markReadFn).toHaveBeenCalledWith('channel:general', owner, 'msg7');
    });

    it('works without an upToMessageId (forwards undefined)', async () => {
      markReadFn.mockResolvedValue({ userEmail: owner, conversationId: 'channel:general' });
      const res = await markReadAction('channel:general');
      expect(res).toEqual({ ok: true });
      expect(markReadFn).toHaveBeenCalledWith('channel:general', owner, undefined);
    });

    it('is auth-gated: unauthenticated returns { ok: false } and never calls the service', async () => {
      actor.mockReturnValue(null);
      const res = await markReadAction('channel:general');
      expect(res.ok).toBe(false);
      expect(markReadFn).not.toHaveBeenCalled();
    });

    it('surfaces the service error message on failure', async () => {
      markReadFn.mockRejectedValue(new Error('not a member of this conversation'));
      const res = await markReadAction('dm:a|b');
      expect(res).toEqual({ ok: false, message: 'not a member of this conversation' });
    });
  });

  describe('setTypingAction', () => {
    it('publishes a typing signal as the owner and returns ok', async () => {
      setTypingFn.mockResolvedValue(undefined);
      const res = await setTypingAction('channel:general', true);
      expect(res).toEqual({ ok: true });
      // Typer is ALWAYS the server-resolved owner — never client-supplied.
      expect(setTypingFn).toHaveBeenCalledWith('channel:general', owner, true);
    });

    it('forwards isTyping=false to stop typing', async () => {
      setTypingFn.mockResolvedValue(undefined);
      const res = await setTypingAction('channel:general', false);
      expect(res).toEqual({ ok: true });
      expect(setTypingFn).toHaveBeenCalledWith('channel:general', owner, false);
    });

    it('is auth-gated: unauthenticated returns { ok: false } and never calls the service', async () => {
      actor.mockReturnValue(null);
      const res = await setTypingAction('channel:general', true);
      expect(res.ok).toBe(false);
      expect(setTypingFn).not.toHaveBeenCalled();
    });
  });
});
