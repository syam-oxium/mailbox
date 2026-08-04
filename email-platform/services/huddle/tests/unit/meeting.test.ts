import { describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildClaims,
  buildGuestEmail,
  createHuddle,
  FileMeetingRepo,
  generateGuestId,
  generateMeetingCode,
  InMemoryMeetingRepo,
  isGuestEmail,
  isMeetingConversationId,
  isValidMeetingCode,
  meetingCodeFromConversationId,
  meetingConversationId,
  normalizeMeetingCode,
  peerJoinedEvent,
  sanitizeGuestName,
  signTicket,
  verifyClaims,
  verifyTicket,
  InMemoryChatBridge,
  type Meeting,
} from '../../src/index';

const ALLOW_ALL = { canSee: async () => true };

describe('meeting domain', () => {
  it('maps codes to the meeting: conversation namespace and back', () => {
    expect(meetingConversationId('abc-defg-hij')).toBe('meeting:abc-defg-hij');
    expect(isMeetingConversationId('meeting:abc-defg-hij')).toBe(true);
    expect(isMeetingConversationId('dm:a@x.com|b@x.com')).toBe(false);
    expect(meetingCodeFromConversationId('meeting:abc-defg-hij')).toBe('abc-defg-hij');
    expect(meetingCodeFromConversationId('meeting:')).toBeNull();
    expect(meetingCodeFromConversationId('channel:general')).toBeNull();
  });

  it('validates code shape strictly', () => {
    expect(isValidMeetingCode('abc-defg-hij')).toBe(true);
    expect(isValidMeetingCode('ab-defg-hij')).toBe(false);
    expect(isValidMeetingCode('abc-defg-hij-x')).toBe(false);
    expect(isValidMeetingCode('ABC-DEFG-HIJ')).toBe(false);
    expect(isValidMeetingCode('ab1-defg-hij')).toBe(false);
  });

  it('normalizes pasted codes, paths, and full URLs down to the bare code', () => {
    expect(normalizeMeetingCode('  ABC-DEFG-HIJ  ')).toBe('abc-defg-hij');
    expect(normalizeMeetingCode('/meet/abc-defg-hij')).toBe('abc-defg-hij');
    expect(normalizeMeetingCode('https://mail.acme.com/meet/abc-defg-hij')).toBe('abc-defg-hij');
    expect(normalizeMeetingCode('https://mail.acme.com/meet/abc-defg-hij?guest=1#x')).toBe(
      'abc-defg-hij',
    );
    expect(normalizeMeetingCode('not a code')).toBeNull();
    expect(normalizeMeetingCode('')).toBeNull();
  });

  it('generates well-formed, distinct codes and guest ids', () => {
    const a = generateMeetingCode();
    const b = generateMeetingCode();
    expect(isValidMeetingCode(a)).toBe(true);
    expect(isValidMeetingCode(b)).toBe(true);
    expect(a).not.toBe(b); // 26^10 space — a collision here means the generator is broken.
    expect(generateGuestId()).toMatch(/^[a-z]{8}$/);
  });

  it('builds and recognizes guest identities', () => {
    const email = buildGuestEmail('abcdwxyz');
    expect(email).toBe('guest-abcdwxyz@guest.meet');
    expect(isGuestEmail(email)).toBe(true);
    expect(isGuestEmail('Guest-ABCDWXYZ@GUEST.MEET')).toBe(true);
    expect(isGuestEmail('a@acme.com')).toBe(false);
  });

  it('sanitizes guest display names', () => {
    expect(sanitizeGuestName('  Priya   Sharma ')).toBe('Priya Sharma');
    expect(sanitizeGuestName('bad\u0000\u0007name')).toBe('bad name');
    expect(sanitizeGuestName('   ')).toBeNull();
    expect(sanitizeGuestName('x'.repeat(200))?.length).toBe(60);
  });
});

describe('guest ticket claims', () => {
  const NOW = 1_700_000_000_000;

  it('round-trips name + guest through sign → verify', () => {
    const claims = buildClaims('guest-abc@guest.meet', 'meeting:abc-defg-hij', NOW, 120_000, {
      name: 'Priya',
      guest: true,
    });
    const token = signTicket(claims, 's3cret');
    const verified = verifyTicket(token, 's3cret', NOW + 1000);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.claims.name).toBe('Priya');
      expect(verified.claims.guest).toBe(true);
      expect(verified.claims.userEmail).toBe('guest-abc@guest.meet');
    }
  });

  it('member claims stay byte-compatible (no extras added)', () => {
    const claims = buildClaims('a@acme.com', 'dm:a|b', NOW, 120_000);
    expect('name' in claims).toBe(false);
    expect('guest' in claims).toBe(false);
  });

  it('rejects well-signed claims with malformed extras', () => {
    expect(
      verifyClaims({ userEmail: 'a@x.com', conversationId: 'c', exp: NOW + 1, name: 7 }, NOW),
    ).toEqual({ ok: false, reason: 'malformed' });
    expect(
      verifyClaims({ userEmail: 'a@x.com', conversationId: 'c', exp: NOW + 1, guest: 'yes' }, NOW),
    ).toEqual({ ok: false, reason: 'malformed' });
  });
});

describe('peerJoinedEvent guest extras', () => {
  const meta = { id: 'sig-1', ts: '2026-08-04T10:00:00.000Z' };

  it('carries name + guest when provided and omits them otherwise', () => {
    const guest = peerJoinedEvent(meta, 'huddle-1', 'guest-abc@guest.meet', {
      name: 'Priya',
      guest: true,
    });
    expect(guest.payload).toEqual({
      userEmail: 'guest-abc@guest.meet',
      name: 'Priya',
      guest: true,
    });
    const member = peerJoinedEvent(meta, 'huddle-1', 'a@acme.com');
    expect(member.payload).toEqual({ userEmail: 'a@acme.com' });
  });
});

describe('meeting huddles skip the ChatBridge', () => {
  it('startOrJoin creates a meeting huddle without posting and with no thread root', async () => {
    const { service, chat } = createHuddle();
    const bridge = chat as InMemoryChatBridge;
    const huddle = await service.startOrJoin(
      'meeting:abc-defg-hij',
      'a@acme.com',
      'channel',
      ALLOW_ALL,
    );
    expect(huddle.threadRootMessageId).toBeUndefined();
    expect(bridge.posts).toHaveLength(0);
  });

  it('leave ends a meeting huddle without posting the ended message', async () => {
    const { service, chat } = createHuddle();
    const bridge = chat as InMemoryChatBridge;
    const huddle = await service.startOrJoin(
      'meeting:abc-defg-hij',
      'a@acme.com',
      'channel',
      ALLOW_ALL,
    );
    await service.leave(huddle.id, 'a@acme.com');
    expect(await service.activeForConversation('meeting:abc-defg-hij')).toBeNull();
    expect(bridge.posts).toHaveLength(0);
  });

  it('chat-conversation huddles still post started + ended (unchanged)', async () => {
    const { service, chat } = createHuddle();
    const bridge = chat as InMemoryChatBridge;
    const huddle = await service.startOrJoin('channel:general', 'a@acme.com', 'channel', ALLOW_ALL);
    expect(huddle.threadRootMessageId).toBe('sysmsg-1');
    await service.leave(huddle.id, 'a@acme.com');
    expect(bridge.posts.map((p) => p.body)).toEqual([
      '🎧 Huddle started',
      expect.stringContaining('Huddle ended'),
    ]);
  });
});

describe('meeting repos', () => {
  const sample: Meeting = {
    code: 'abc-defg-hij',
    title: 'Design sync',
    createdBy: 'A@Acme.com',
    createdAt: '2026-08-04T10:00:00.000Z',
    scheduledFor: '2026-08-05T09:00:00.000Z',
  };

  it('in-memory: saves normalized, looks up case-insensitively, lists', async () => {
    const repo = new InMemoryMeetingRepo();
    await repo.save(sample);
    const got = await repo.getByCode('ABC-DEFG-HIJ');
    expect(got?.createdBy).toBe('a@acme.com');
    expect(got?.title).toBe('Design sync');
    expect(await repo.list()).toHaveLength(1);
    expect(await repo.getByCode('zzz-zzzz-zzz')).toBeNull();
  });

  it('file store: round-trips meetings.json in the huddle store dir', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'meet-store-'));
    try {
      const repo = new FileMeetingRepo(dir);
      await repo.save(sample);
      // A separate repo instance over the same dir sees the write (fresh hydrate).
      const other = new FileMeetingRepo(dir);
      const got = await other.getByCode('abc-defg-hij');
      expect(got?.scheduledFor).toBe('2026-08-05T09:00:00.000Z');
      expect(got?.createdBy).toBe('a@acme.com');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
