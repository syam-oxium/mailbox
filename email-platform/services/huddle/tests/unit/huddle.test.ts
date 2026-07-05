import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createHuddle,
  activeParticipants,
  isActive,
  isParticipant,
  normalizeEmail,
  normalizeHuddle,
  withMute,
  withParticipantJoined,
  withParticipantLeft,
  withScreenshare,
  withVideo,
  buildClaims,
  verifyClaims,
  signTicket,
  verifyTicket,
  FileHuddleRepo,
  InProcessHuddleRealtime,
  InMemoryChatBridge,
  type Authz,
  type Clock,
  type Huddle,
  type HuddleSignalEnvelope,
} from '../../src/index';

/** A hand-advanced clock for deterministic time-based tests. */
class FakeClock implements Clock {
  constructor(private ms: number) {}
  now(): Date {
    return new Date(this.ms);
  }
  advance(ms: number): void {
    this.ms += ms;
  }
}

/** An Authz seam that says yes to everyone except a configurable deny set. */
class FakeAuthz implements Authz {
  constructor(private readonly denied: Set<string> = new Set()) {}
  async canSee(_conversationId: string, userEmail: string): Promise<boolean> {
    return !this.denied.has(normalizeEmail(userEmail));
  }
}

const AT_1 = '2026-07-05T10:00:00.000Z';
const AT_2 = '2026-07-05T10:05:00.000Z';

function baseHuddle(overrides: Partial<Huddle> = {}): Huddle {
  return {
    id: 'huddle-1',
    conversationId: 'dm:a@acme.com|b@acme.com',
    kind: 'dm',
    startedBy: 'a@acme.com',
    startedAt: AT_1,
    participants: [
      { email: 'a@acme.com', joinedAt: AT_1, muted: false, video: false, screensharing: false },
    ],
    ...overrides,
  };
}

describe('huddle / domain — pure helpers', () => {
  it('activeParticipants / isActive: a fresh huddle with one member is active', () => {
    const h = baseHuddle();
    expect(activeParticipants(h)).toHaveLength(1);
    expect(isActive(h)).toBe(true);
  });

  it('isActive is false once endedAt is set, or when nobody is active', () => {
    expect(isActive(baseHuddle({ endedAt: AT_2 }))).toBe(false);
    const allLeft = baseHuddle({
      participants: [
        {
          email: 'a@acme.com',
          joinedAt: AT_1,
          leftAt: AT_2,
          muted: false,
          video: false,
          screensharing: false,
        },
      ],
    });
    expect(isActive(allLeft)).toBe(false);
    expect(activeParticipants(allLeft)).toHaveLength(0);
  });

  it('withParticipantJoined is immutable and appends a new active row', () => {
    const h = baseHuddle();
    const next = withParticipantJoined(h, 'B@ACME.com', AT_2);
    expect(next).not.toBe(h);
    expect(h.participants).toHaveLength(1); // input not mutated
    expect(next.participants).toHaveLength(2);
    expect(isParticipant(next, 'b@acme.com')).toBe(true);
    expect(next.participants[1]?.email).toBe('b@acme.com'); // normalized
  });

  it('withParticipantJoined is a no-op when the email is already active', () => {
    const h = baseHuddle();
    const next = withParticipantJoined(h, 'a@acme.com', AT_2);
    expect(next).toBe(h);
  });

  it('re-join clears a prior leftAt on the same row and un-ends the huddle', () => {
    const left = withParticipantLeft(baseHuddle(), 'a@acme.com', AT_2);
    const ended: Huddle = { ...left, endedAt: AT_2 };
    const rejoined = withParticipantJoined(ended, 'a@acme.com', '2026-07-05T10:10:00.000Z');
    expect(rejoined.participants).toHaveLength(1); // no duplicate row
    expect(rejoined.participants[0]?.leftAt).toBeUndefined();
    expect(rejoined.endedAt).toBeUndefined();
    expect(isActive(rejoined)).toBe(true);
  });

  it('withParticipantLeft is immutable and does not set endedAt', () => {
    const h = withParticipantJoined(baseHuddle(), 'b@acme.com', AT_2);
    const next = withParticipantLeft(h, 'a@acme.com', AT_2);
    expect(next).not.toBe(h);
    expect(next.participants.find((p) => p.email === 'a@acme.com')?.leftAt).toBe(AT_2);
    expect(next.endedAt).toBeUndefined();
    expect(activeParticipants(next)).toHaveLength(1); // b still active
  });

  it('withMute flips only the target active participant, immutably', () => {
    const h = withParticipantJoined(baseHuddle(), 'b@acme.com', AT_2);
    const next = withMute(h, 'A@acme.com', true);
    expect(next).not.toBe(h);
    expect(next.participants.find((p) => p.email === 'a@acme.com')?.muted).toBe(true);
    expect(next.participants.find((p) => p.email === 'b@acme.com')?.muted).toBe(false);
  });

  it('withVideo flips only the target active participant, immutably (M2)', () => {
    const h = withParticipantJoined(baseHuddle(), 'b@acme.com', AT_2);
    const next = withVideo(h, 'A@acme.com', true);
    expect(next).not.toBe(h);
    expect(next.participants.find((p) => p.email === 'a@acme.com')?.video).toBe(true);
    expect(next.participants.find((p) => p.email === 'b@acme.com')?.video).toBe(false);
    // A left participant is not touched.
    const left = withParticipantLeft(next, 'a@acme.com', AT_2);
    expect(withVideo(left, 'a@acme.com', false)).toEqual(left);
  });

  it('withScreenshare flips only the target active participant, immutably (M3)', () => {
    const h = withParticipantJoined(baseHuddle(), 'b@acme.com', AT_2);
    const next = withScreenshare(h, 'A@acme.com', true);
    expect(next).not.toBe(h);
    expect(next.participants.find((p) => p.email === 'a@acme.com')?.screensharing).toBe(true);
    expect(next.participants.find((p) => p.email === 'b@acme.com')?.screensharing).toBe(false);
    // A left participant is not touched.
    const left = withParticipantLeft(next, 'a@acme.com', AT_2);
    expect(withScreenshare(left, 'a@acme.com', false)).toEqual(left);
  });

  it('normalizeHuddle fills legacy defaults and normalizes emails (back-compat)', () => {
    // A legacy-shaped row missing the boolean flags and with a mixed-case email.
    const raw = {
      id: 'huddle-legacy',
      conversationId: 'channel:general',
      kind: 'channel',
      startedBy: 'Starter@Acme.COM',
      startedAt: AT_1,
      participants: [{ email: 'P@Acme.com', joinedAt: AT_1 }],
    } as unknown as Huddle;
    const norm = normalizeHuddle(raw);
    expect(norm.startedBy).toBe('starter@acme.com');
    expect(norm.participants[0]).toMatchObject({
      email: 'p@acme.com',
      muted: false,
      video: false,
      screensharing: false,
    });
  });
});

describe('huddle / ticket — sign & verify', () => {
  const SECRET = 'test-secret-value';
  const NOW = 1_700_000_000_000;

  it('buildClaims sets exp = issuedAt + ttl and normalizes email', () => {
    const claims = buildClaims('User@Acme.com', 'conv-1', NOW, 120_000);
    expect(claims.userEmail).toBe('user@acme.com');
    expect(claims.exp).toBe(NOW + 120_000);
  });

  it('verifyClaims accepts fresh, well-formed claims', () => {
    const claims = buildClaims('u@acme.com', 'conv-1', NOW, 120_000);
    const res = verifyClaims(claims, NOW);
    expect(res.ok).toBe(true);
  });

  it('verifyClaims rejects expired and malformed claims', () => {
    const claims = buildClaims('u@acme.com', 'conv-1', NOW, 120_000);
    expect(verifyClaims(claims, NOW + 200_000)).toEqual({ ok: false, reason: 'expired' });
    expect(verifyClaims({ userEmail: 'u@acme.com' }, NOW)).toEqual({
      ok: false,
      reason: 'malformed',
    });
    expect(verifyClaims(null, NOW)).toEqual({ ok: false, reason: 'malformed' });
  });

  it('signTicket → verifyTicket round-trips a valid ticket', () => {
    const claims = buildClaims('u@acme.com', 'conv-1', NOW, 120_000);
    const token = signTicket(claims, SECRET);
    const res = verifyTicket(token, SECRET, NOW);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.claims.userEmail).toBe('u@acme.com');
      expect(res.claims.conversationId).toBe('conv-1');
    }
  });

  it('verifyTicket rejects an expired ticket', () => {
    const token = signTicket(buildClaims('u@acme.com', 'conv-1', NOW, 120_000), SECRET);
    expect(verifyTicket(token, SECRET, NOW + 200_000)).toEqual({ ok: false, reason: 'expired' });
  });

  it('verifyTicket rejects a tampered payload (bad signature)', () => {
    const token = signTicket(buildClaims('u@acme.com', 'conv-1', NOW, 120_000), SECRET);
    const [payload, mac] = token.split('.');
    // Flip the payload but keep the old MAC → signature no longer matches.
    const forged = signTicket(buildClaims('attacker@evil.com', 'conv-1', NOW, 120_000), SECRET);
    const tampered = `${forged.split('.')[0]}.${mac}`;
    expect(verifyTicket(tampered, SECRET, NOW)).toEqual({ ok: false, reason: 'malformed' });
    // A wrong secret is also rejected.
    expect(verifyTicket(`${payload}.${mac}`, 'wrong-secret', NOW)).toEqual({
      ok: false,
      reason: 'malformed',
    });
  });

  it('verifyTicket rejects a structurally invalid token string', () => {
    expect(verifyTicket('no-dot-here', SECRET, NOW)).toEqual({ ok: false, reason: 'malformed' });
    expect(verifyTicket('.trailing', SECRET, NOW)).toEqual({ ok: false, reason: 'malformed' });
  });
});

describe('huddle / service — lifecycle', () => {
  const CONV = 'dm:a@acme.com|b@acme.com';

  it('startOrJoin creates a huddle, posts the thread root, and stores its id', async () => {
    const clock = new FakeClock(Date.parse(AT_1));
    const { service, chat } = createHuddle({ clock });
    const bridge = chat as InMemoryChatBridge;
    const huddle = await service.startOrJoin(CONV, 'A@acme.com', 'dm', new FakeAuthz());
    expect(huddle.startedBy).toBe('a@acme.com');
    expect(huddle.threadRootMessageId).toBe('sysmsg-1');
    expect(bridge.posts[0]).toMatchObject({ conversationId: CONV, body: '🎧 Huddle started' });
    expect(isActive(huddle)).toBe(true);
  });

  it('startOrJoin is idempotent: a 2nd join resolves to the SAME huddle (one thread root)', async () => {
    const clock = new FakeClock(Date.parse(AT_1));
    const { service, chat } = createHuddle({ clock });
    const bridge = chat as InMemoryChatBridge;
    const first = await service.startOrJoin(CONV, 'a@acme.com', 'dm', new FakeAuthz());
    const second = await service.startOrJoin(CONV, 'b@acme.com', 'dm', new FakeAuthz());
    expect(second.id).toBe(first.id);
    expect(activeParticipants(second)).toHaveLength(2);
    // Only ONE "started" message — the second join must not re-post the thread root.
    expect(bridge.posts).toHaveLength(1);
  });

  it('leave ends the huddle and posts the ended message when the last participant leaves', async () => {
    const clock = new FakeClock(Date.parse(AT_1));
    const { service, chat } = createHuddle({ clock });
    const bridge = chat as InMemoryChatBridge;
    const created = await service.startOrJoin(CONV, 'a@acme.com', 'dm', new FakeAuthz());
    await service.startOrJoin(CONV, 'b@acme.com', 'dm', new FakeAuthz());
    clock.advance(90_000); // 1m30s later
    await service.leave(created.id, 'a@acme.com');
    // b still active → not ended yet, no end message.
    expect(await service.activeForConversation(CONV)).not.toBeNull();
    expect(bridge.posts).toHaveLength(1);
    const ended = await service.leave(created.id, 'b@acme.com');
    expect(ended.endedAt).toBeTruthy();
    expect(isActive(ended)).toBe(false);
    expect(await service.activeForConversation(CONV)).toBeNull();
    expect(bridge.posts).toHaveLength(2);
    expect(bridge.posts[1]?.body).toMatch(/^Huddle ended \(/);
  });

  it('setMute publishes peer.muted and persists the flag', async () => {
    const clock = new FakeClock(Date.parse(AT_1));
    const { service, realtime } = createHuddle({ clock });
    const events: HuddleSignalEnvelope[] = [];
    (realtime as InProcessHuddleRealtime).subscribe((e) => events.push(e));
    const created = await service.startOrJoin(CONV, 'a@acme.com', 'dm', new FakeAuthz());
    const muted = await service.setMute(created.id, 'a@acme.com', true);
    expect(muted.participants[0]?.muted).toBe(true);
    expect(events.some((e) => e.type === 'peer.muted')).toBe(true);
  });

  it('setVideo publishes peer.video and persists the flag (M2)', async () => {
    const clock = new FakeClock(Date.parse(AT_1));
    const { service, realtime } = createHuddle({ clock });
    const events: HuddleSignalEnvelope[] = [];
    (realtime as InProcessHuddleRealtime).subscribe((e) => events.push(e));
    const created = await service.startOrJoin(CONV, 'a@acme.com', 'dm', new FakeAuthz());
    const off = await service.setVideo(created.id, 'a@acme.com', false);
    expect(off.participants[0]?.video).toBe(false);
    const on = await service.setVideo(created.id, 'a@acme.com', true);
    expect(on.participants[0]?.video).toBe(true);
    const video = events.filter((e) => e.type === 'peer.video');
    expect(video).toHaveLength(2);
    expect((video[1]?.payload as { on: boolean }).on).toBe(true);
  });

  it('setVideo on an unknown huddle throws NotFound (M2)', async () => {
    const { service } = createHuddle();
    await expect(service.setVideo('huddle-missing', 'a@acme.com', true)).rejects.toThrow(
      /not found/,
    );
  });

  it('setScreenshare publishes peer.screenshare and persists the flag (M3)', async () => {
    const clock = new FakeClock(Date.parse(AT_1));
    const { service, realtime } = createHuddle({ clock });
    const events: HuddleSignalEnvelope[] = [];
    (realtime as InProcessHuddleRealtime).subscribe((e) => events.push(e));
    const created = await service.startOrJoin(CONV, 'a@acme.com', 'channel', new FakeAuthz());
    const on = await service.setScreenshare(created.id, 'a@acme.com', true);
    expect(on.participants[0]?.screensharing).toBe(true);
    const off = await service.setScreenshare(created.id, 'a@acme.com', false);
    expect(off.participants[0]?.screensharing).toBe(false);
    const share = events.filter((e) => e.type === 'peer.screenshare');
    expect(share).toHaveLength(2);
    expect((share[0]?.payload as { on: boolean }).on).toBe(true);
    expect((share[1]?.payload as { on: boolean }).on).toBe(false);
  });

  it('setScreenshare on an unknown huddle throws NotFound (M3)', async () => {
    const { service } = createHuddle();
    await expect(service.setScreenshare('huddle-missing', 'a@acme.com', true)).rejects.toThrow(
      /not found/,
    );
  });

  it('startOrJoin denies a caller who cannot see the conversation (canSee gate)', async () => {
    const { service, chat } = createHuddle();
    const bridge = chat as InMemoryChatBridge;
    const authz = new FakeAuthz(new Set(['stranger@evil.com']));
    await expect(service.startOrJoin(CONV, 'stranger@evil.com', 'dm', authz)).rejects.toThrow(
      /not a member/,
    );
    // A denied caller must not have created a huddle or posted anything.
    expect(bridge.posts).toHaveLength(0);
    expect(await service.activeForConversation(CONV)).toBeNull();
  });

  it('leave on an unknown huddle throws NotFound', async () => {
    const { service } = createHuddle();
    await expect(service.leave('huddle-missing', 'a@acme.com')).rejects.toThrow(/not found/);
  });

  it('publishes a huddle.lifecycle envelope on start and on end', async () => {
    const clock = new FakeClock(Date.parse(AT_1));
    const { service, realtime } = createHuddle({ clock });
    const lifecycle: HuddleSignalEnvelope[] = [];
    (realtime as InProcessHuddleRealtime).subscribe((e) => {
      if (e.type === 'huddle.lifecycle') lifecycle.push(e);
    });
    const created = await service.startOrJoin(CONV, 'a@acme.com', 'dm', new FakeAuthz());
    await service.leave(created.id, 'a@acme.com');
    expect(lifecycle).toHaveLength(2);
    expect((lifecycle[0]?.payload as { active: boolean }).active).toBe(true);
    expect((lifecycle[1]?.payload as { active: boolean }).active).toBe(false);
  });
});

describe('huddle / FileHuddleRepo — durability & active index', () => {
  const dirs: string[] = [];
  async function tmpDir(): Promise<string> {
    const dir = await fs.mkdtemp(join(tmpdir(), 'huddle-store-'));
    dirs.push(dir);
    return dir;
  }
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
  });

  it('save → get round-trips through disk and normalizes on read', async () => {
    const repo = new FileHuddleRepo(await tmpDir());
    await repo.save(baseHuddle());
    const got = await repo.get('huddle-1');
    expect(got?.startedBy).toBe('a@acme.com');
    expect(got?.participants[0]?.screensharing).toBe(false);
  });

  it('activeForConversation returns the live huddle, null once it ends', async () => {
    const dir = await tmpDir();
    const repo = new FileHuddleRepo(dir);
    const clock = new FakeClock(Date.parse(AT_1));
    const { service } = createHuddle({ repo, clock });
    const created = await service.startOrJoin('conv-x', 'a@acme.com', 'channel', new FakeAuthz());
    expect((await repo.activeForConversation('conv-x'))?.id).toBe(created.id);
    await service.leave(created.id, 'a@acme.com');
    expect(await repo.activeForConversation('conv-x')).toBeNull();
    // The version sentinel was written.
    await expect(fs.stat(join(dir, 'huddle-store-version.json'))).resolves.toBeTruthy();
  });
});
