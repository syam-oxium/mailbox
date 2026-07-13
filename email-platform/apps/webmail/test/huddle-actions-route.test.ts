import { describe, it, expect, vi, beforeEach } from 'vitest';
import { verifyTicket } from '@email-platform/huddle';
import type { Conversation } from '@email-platform/chat';

/**
 * Layer-3 webmail huddle integration (huddle plan §5.3 / §8 test list): `mintHuddleTicket` mints a
 * ticket ONLY for a `canSee` member (the actor is server-resolved, never client-supplied), and the
 * internal `/api/huddle/system-message` route rejects a bad/absent bridge secret. Uses the REAL
 * `canSee` (from `@email-platform/chat`) + the REAL ticket crypto (via `verifyTicket`) so the test
 * proves what webmail signs is exactly what the gateway verifies.
 */

const TICKET_SECRET = 'test-ticket-secret';
const BRIDGE_SECRET = 'test-bridge-secret';

const actor = vi.fn();
const getConversationFn = vi.fn();
const activeForConversationFn = vi.fn();
const sendMessageFn = vi.fn();
const sendSystemMessageFn = vi.fn();
const ensureDmFn = vi.fn();

vi.mock('@app/lib/session', () => ({
  getActor: () => actor(),
}));

vi.mock('@app/lib/platform', () => ({
  platform: {
    chat: {
      getConversation: (id: string) => getConversationFn(id),
      sendMessage: (...args: unknown[]) => sendMessageFn(...args),
      sendSystemMessage: (...args: unknown[]) => sendSystemMessageFn(...args),
      ensureDm: (...args: unknown[]) => ensureDmFn(...args),
    },
    huddle: {
      activeForConversation: (id: string) => activeForConversationFn(id),
    },
  },
}));

import {
  mintHuddleTicket,
  getActiveHuddle,
  ringToHuddle,
} from '@app/app/mail/chats/huddle/actions';
import { POST } from '@app/app/api/huddle/system-message/route';

const MEMBER = 'me@acme.com';
const OUTSIDER = 'nosy@acme.com';
const CONV_ID = 'dm:a|b';

/** A private DM whose members are MEMBER + one other — an outsider must NOT be able to `canSee` it. */
function privateDm(): Conversation {
  return {
    id: CONV_ID,
    kind: 'dm',
    visibility: 'private',
    memberEmails: [MEMBER, 'peer@acme.com'],
    createdAt: '2026-01-01T00:00:00.000Z',
  } as unknown as Conversation;
}

const signedIn = (email: string) => ({
  userId: 'u1',
  email,
  roles: [],
  phishingResistant: true,
});

beforeEach(() => {
  actor.mockReset();
  getConversationFn.mockReset();
  activeForConversationFn.mockReset();
  sendMessageFn.mockReset();
  sendSystemMessageFn.mockReset();
  ensureDmFn.mockReset();
  process.env.HUDDLE_TICKET_SECRET = TICKET_SECRET;
  process.env.HUDDLE_CHAT_BRIDGE_SECRET = BRIDGE_SECRET;
  process.env.HUDDLE_STUN_HOST = 'stun.example.test';
  process.env.HUDDLE_WS_URL = 'wss://mail.example.test/huddle/ws';
});

describe('mintHuddleTicket', () => {
  it('mints a valid, verifiable ticket for a canSee member', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    getConversationFn.mockResolvedValue(privateDm());

    const res = await mintHuddleTicket(CONV_ID);
    expect(res.ok).toBe(true);
    expect(res.ticket).toBeDefined();
    expect(res.ticket!.wsUrl).toBe('wss://mail.example.test/huddle/ws');
    // No TURN_SECRET in this test → STUN-only (TURN relay is opt-in via env).
    expect(res.ticket!.iceServers).toEqual([{ urls: 'stun:stun.example.test:3478' }]);

    // The token round-trips through the gateway's own verifier under the shared secret — proving
    // webmail signs exactly what the gateway checks. Claims bind the server-resolved actor + conv.
    const verified = verifyTicket(res.ticket!.token, TICKET_SECRET, Date.now());
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.claims.userEmail).toBe(MEMBER);
      expect(verified.claims.conversationId).toBe(CONV_ID);
      expect(verified.claims.exp).toBeGreaterThan(Date.now());
    }
    // A token signed under the RIGHT claims but checked with the WRONG secret must be rejected.
    expect(verifyTicket(res.ticket!.token, 'other-secret', Date.now()).ok).toBe(false);
  });

  it('refuses a signed-in user who cannot see the conversation — no token leaked', async () => {
    actor.mockReturnValue(signedIn(OUTSIDER));
    getConversationFn.mockResolvedValue(privateDm());

    const res = await mintHuddleTicket(CONV_ID);
    expect(res.ok).toBe(false);
    expect(res.ticket).toBeUndefined();
  });

  it('is auth-gated: unauthenticated returns { ok: false } and no ticket', async () => {
    actor.mockReturnValue(null);
    const res = await mintHuddleTicket(CONV_ID);
    expect(res.ok).toBe(false);
    expect(res.ticket).toBeUndefined();
    expect(getConversationFn).not.toHaveBeenCalled();
  });

  it('adds TURN over BOTH udp and tcp when TURN_SECRET is set (tcp = UDP-blocked-network fix)', async () => {
    process.env.TURN_SECRET = 'turn-secret';
    process.env.HUDDLE_TURN_HOST = 'turn.example.test';
    actor.mockReturnValue(signedIn(MEMBER));
    getConversationFn.mockResolvedValue(privateDm());

    const res = await mintHuddleTicket(CONV_ID);
    expect(res.ok).toBe(true);
    const urls = res.ticket!.iceServers.map((s) => s.urls);
    expect(urls).toContain('stun:stun.example.test:3478');
    expect(urls).toContain('turn:turn.example.test:3478?transport=udp');
    // The TCP relay is the important one — it punches through networks that drop all UDP.
    expect(urls).toContain('turn:turn.example.test:3478?transport=tcp');
    // The TURN entries carry time-limited HMAC creds; STUN carries none.
    const tcp = res.ticket!.iceServers.find((s) => s.urls.includes('transport=tcp'));
    expect(tcp?.username).toContain(':me@acme.com');
    expect(tcp?.credential).toBeTruthy();
    delete process.env.TURN_SECRET;
    delete process.env.HUDDLE_TURN_HOST;
  });

  it('fails closed when the conversation does not exist', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    getConversationFn.mockResolvedValue(null);
    const res = await mintHuddleTicket(CONV_ID);
    expect(res.ok).toBe(false);
    expect(res.ticket).toBeUndefined();
  });
});

describe('getActiveHuddle', () => {
  it('returns the active huddle badge for a member', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    getConversationFn.mockResolvedValue(privateDm());
    activeForConversationFn.mockResolvedValue({
      id: 'huddle_1',
      participants: [
        { email: MEMBER, joinedAt: 'x', muted: false, video: false, screensharing: false },
        {
          email: 'peer@acme.com',
          joinedAt: 'x',
          leftAt: 'y',
          muted: false,
          video: false,
          screensharing: false,
        },
      ],
    });
    const res = await getActiveHuddle(CONV_ID);
    expect(res).toEqual({ ok: true, huddle: { huddleId: 'huddle_1', participantCount: 1 } });
  });

  it('returns null when no huddle is live', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    getConversationFn.mockResolvedValue(privateDm());
    activeForConversationFn.mockResolvedValue(null);
    const res = await getActiveHuddle(CONV_ID);
    expect(res).toEqual({ ok: true, huddle: null });
  });

  it('refuses a non-member', async () => {
    actor.mockReturnValue(signedIn(OUTSIDER));
    getConversationFn.mockResolvedValue(privateDm());
    const res = await getActiveHuddle(CONV_ID);
    expect(res.ok).toBe(false);
    expect(activeForConversationFn).not.toHaveBeenCalled();
  });
});

describe('ringToHuddle (Stage 2)', () => {
  const CHANNEL_ID = 'channel-1';
  /** A private channel whose members are MEMBER + sam — the ring target must also be a member. */
  function privateChannel(): Conversation {
    return {
      id: CHANNEL_ID,
      kind: 'channel',
      name: 'planning',
      visibility: 'private',
      memberEmails: [MEMBER, 'sam@acme.com'],
      createdAt: '2026-01-01T00:00:00.000Z',
    } as unknown as Conversation;
  }

  it('delivers the ring: ensures the DM and sends the 🎧 invite with the auto-join link', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    getConversationFn.mockResolvedValue(privateChannel());
    ensureDmFn.mockResolvedValue({ id: 'dm:me|sam' });
    sendMessageFn.mockResolvedValue({ id: 'msg1' });

    const res = await ringToHuddle(CHANNEL_ID, 'sam@acme.com');
    expect(res.ok).toBe(true);
    expect(ensureDmFn).toHaveBeenCalledWith(MEMBER, 'sam@acme.com');
    const [dmId, sender, body, opts] = sendMessageFn.mock.calls[0] as [
      string,
      string,
      string,
      { format?: string },
    ];
    expect(dmId).toBe('dm:me|sam');
    expect(sender).toBe(MEMBER);
    expect(opts?.format).toBe('html');
    expect(body).toContain('🎧');
    expect(body).toContain('#planning');
    expect(body).toContain(`/mail/chats?c=${CHANNEL_ID}`);
    expect(body).toContain('huddle=1');
  });

  it('is auth-gated: unauthenticated rings nothing', async () => {
    actor.mockReturnValue(null);
    const res = await ringToHuddle(CHANNEL_ID, 'sam@acme.com');
    expect(res.ok).toBe(false);
    expect(ensureDmFn).not.toHaveBeenCalled();
  });

  it('refuses a ringer who cannot see the conversation', async () => {
    actor.mockReturnValue(signedIn(OUTSIDER));
    getConversationFn.mockResolvedValue(privateChannel());
    const res = await ringToHuddle(CHANNEL_ID, 'sam@acme.com');
    expect(res.ok).toBe(false);
    expect(ensureDmFn).not.toHaveBeenCalled();
  });

  it('refuses a target who is not a member of the private channel — no huddle leak', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    getConversationFn.mockResolvedValue(privateChannel());
    const res = await ringToHuddle(CHANNEL_ID, OUTSIDER);
    expect(res.ok).toBe(false);
    expect(res.message).toMatch(/not a member/i);
    expect(ensureDmFn).not.toHaveBeenCalled();
  });

  it('refuses DM huddles (P2P, capped at two) and ringing yourself', async () => {
    actor.mockReturnValue(signedIn(MEMBER));
    getConversationFn.mockResolvedValue(privateDm());
    const dmRes = await ringToHuddle(CONV_ID, 'peer@acme.com');
    expect(dmRes.ok).toBe(false);
    expect(dmRes.message).toMatch(/channel/i);

    const selfRes = await ringToHuddle(CHANNEL_ID, MEMBER);
    expect(selfRes.ok).toBe(false);
    expect(ensureDmFn).not.toHaveBeenCalled();
  });
});

describe('POST /api/huddle/system-message', () => {
  function req(body: unknown, secret?: string): Request {
    return new Request('http://localhost/api/huddle/system-message', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(secret !== undefined ? { 'x-huddle-bridge-secret': secret } : {}),
      },
      body: JSON.stringify(body),
    });
  }

  it('rejects a bad bridge secret with 401 and never posts a message', async () => {
    const res = await POST(
      req({ conversationId: CONV_ID, body: '🎧 Huddle started' }, 'wrong-secret'),
    );
    expect(res.status).toBe(401);
    expect(sendSystemMessageFn).not.toHaveBeenCalled();
  });

  it('rejects a missing bridge secret with 401', async () => {
    const res = await POST(req({ conversationId: CONV_ID, body: 'hi' }));
    expect(res.status).toBe(401);
    expect(sendSystemMessageFn).not.toHaveBeenCalled();
  });

  it('posts via sendSystemMessage (bypasses canSee) and returns its id with a valid secret', async () => {
    sendSystemMessageFn.mockResolvedValue({ id: 'msg_42' });
    // CONV_ID is a private DM — `system` is not a member, so the route MUST use the system path, not
    // `sendMessage` (which would be rejected by canSee). This is the fix for "huddle only works in
    // public channels": DM + private-channel huddles can now post their lifecycle messages.
    const res = await POST(
      req({ conversationId: CONV_ID, body: '🎧 Huddle started' }, BRIDGE_SECRET),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'msg_42' });
    expect(sendSystemMessageFn).toHaveBeenCalledWith(CONV_ID, '🎧 Huddle started');
    // It must NOT fall back to the membership-gated plain send.
    expect(sendMessageFn).not.toHaveBeenCalled();
  });

  it('maps a system-message post failure to 422', async () => {
    sendSystemMessageFn.mockRejectedValue(new Error('conversation gone'));
    const res = await POST(
      req({ conversationId: CONV_ID, body: 'Huddle ended (1m)' }, BRIDGE_SECRET),
    );
    expect(res.status).toBe(422);
  });

  it('rejects a payload missing conversationId/body with 400', async () => {
    const res = await POST(req({ conversationId: '' }, BRIDGE_SECRET));
    expect(res.status).toBe(400);
    expect(sendSystemMessageFn).not.toHaveBeenCalled();
  });
});
