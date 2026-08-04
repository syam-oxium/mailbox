import { EventEmitter } from 'node:events';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  signTicket,
  buildClaims,
  createHuddle,
  activeParticipants,
  meetingConversationId,
  buildGuestEmail,
  InMemoryChatBridge,
  type Authz,
  type HuddleSignalEnvelope,
  type WelcomePayload,
  type PeerJoinedPayload,
} from '@email-platform/huddle';

/**
 * Integration coverage for STANDALONE MEETINGS + GUESTS at the gateway (Meet-style huddles):
 * - a huddle in the `meeting:` namespace starts/ends with NO ChatBridge posts (no chat thread);
 * - a guest ticket's `name`/`guest` extras ride `peer.joined` and the `welcome` roster;
 * - a guest ticket for a NON-meeting conversation is rejected at connect (4401), even though its
 *   signature is valid — the defense-in-depth namespace check at the trust boundary.
 * Mirrors room-relay.test.ts's fake-socket harness (autostart guard + dynamic import).
 */

process.env.HUDDLE_SFU_NO_AUTOSTART = '1';
let HuddleGatewayCtor: typeof import('../../src/gateway').HuddleGateway;
type HuddleGatewayType = import('../../src/gateway').HuddleGateway;

const SECRET = 'meeting-guest-test-secret';
const ALLOW_ALL: Authz = { canSee: async () => true };
let frameSeq = 0;
const nextFrameId = (prefix: string): string => `${prefix}-${(frameSeq += 1)}`;
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

class FakeSocket extends EventEmitter {
  static readonly OPEN = 1;
  readonly OPEN = FakeSocket.OPEN;
  readyState = FakeSocket.OPEN;
  readonly sent: HuddleSignalEnvelope[] = [];
  closedWith: number | undefined;

  send(data: string): void {
    this.sent.push(JSON.parse(data) as HuddleSignalEnvelope);
  }
  close(code?: number): void {
    this.readyState = 3;
    this.closedWith = code;
  }
  emitMessage(env: unknown): void {
    this.emit('message', Buffer.from(JSON.stringify(env)));
  }
  byType(type: string): HuddleSignalEnvelope[] {
    return this.sent.filter((e) => e.type === type);
  }
}

function ticketFor(
  email: string,
  conversationId: string,
  extras?: { name?: string; guest?: boolean },
): string {
  return signTicket(buildClaims(email, conversationId, Date.now(), 120_000, extras), SECRET);
}

async function connectAndJoin(gateway: HuddleGatewayType, token: string): Promise<FakeSocket> {
  const ws = new FakeSocket();
  const req = {
    url: `/huddle/ws?token=${token}`,
  } as unknown as import('node:http').IncomingMessage;
  gateway.handleConnection(ws as never, req, SECRET);
  ws.emitMessage({ v: 1, type: 'join', id: nextFrameId('join'), ts: '', payload: {} });
  await tick();
  return ws;
}

describe('gateway — standalone meeting huddles with guests', () => {
  it('member + guest join a meeting: huddle, guest extras ride the roster, no chat posts ever', async () => {
    const chat = new InMemoryChatBridge();
    const { service, repo } = createHuddle({ chat });
    // No SFU registry: the channel join degrades to the relay path, which is all this test needs.
    const gateway = new HuddleGatewayCtor(service, ALLOW_ALL);
    const conversationId = meetingConversationId('abc-defg-hij');
    const guestEmail = buildGuestEmail('abcdwxyz');

    // The org member starts the meeting huddle.
    const host = await connectAndJoin(gateway, ticketFor('host@acme.com', conversationId));
    expect(host.byType('welcome')).toHaveLength(1);

    // The guest joins with name+guest extras in the ticket.
    const guest = await connectAndJoin(
      gateway,
      ticketFor(guestEmail, conversationId, { name: 'Priya', guest: true }),
    );
    expect(guest.byType('welcome')).toHaveLength(1);

    // The host's peer.joined for the guest carries the display name + unverified flag.
    const joins = host
      .byType('peer.joined')
      .map((e) => e.payload as PeerJoinedPayload)
      .filter((p) => p.userEmail === guestEmail);
    expect(joins).toHaveLength(1);
    expect(joins[0]).toMatchObject({ name: 'Priya', guest: true });

    // A LATE member's welcome roster carries the guest extras for the already-present guest.
    const late = await connectAndJoin(gateway, ticketFor('late@acme.com', conversationId));
    const welcome = late.byType('welcome')[0]!.payload as WelcomePayload;
    const guestRow = welcome.peers.find((p) => p.userEmail === guestEmail);
    expect(guestRow).toMatchObject({ name: 'Priya', guest: true });
    // Member rows carry no extras.
    const hostRow = welcome.peers.find((p) => p.userEmail === 'host@acme.com');
    expect(hostRow).toEqual({ userEmail: 'host@acme.com' });

    // The persisted huddle holds all three actives, kind channel (payload omitted kind → channel).
    const live = await repo.activeForConversation(conversationId);
    expect(live!.kind).toBe('channel');
    expect(
      activeParticipants(live!)
        .map((p) => p.email)
        .sort(),
    ).toEqual([guestEmail, 'host@acme.com', 'late@acme.com'].sort());

    // Everyone leaves: the huddle ends cleanly and the ChatBridge was NEVER touched — there is no
    // chat conversation behind a meeting.
    host.emit('close');
    await tick();
    guest.emit('close');
    await tick();
    late.emit('close');
    await tick();
    expect(await repo.activeForConversation(conversationId)).toBeNull();
    expect(chat.posts).toHaveLength(0);
  });

  it('rejects a well-signed GUEST ticket for a non-meeting conversation at connect (4401)', async () => {
    const { service } = createHuddle();
    const gateway = new HuddleGatewayCtor(service, ALLOW_ALL);
    const ws = new FakeSocket();
    const token = ticketFor(buildGuestEmail('abcdwxyz'), 'dm:a@acme.com|b@acme.com', {
      name: 'Mallory',
      guest: true,
    });
    const req = {
      url: `/huddle/ws?token=${token}`,
    } as unknown as import('node:http').IncomingMessage;
    gateway.handleConnection(ws as never, req, SECRET);
    await tick();
    expect(ws.closedWith).toBe(4401);
    expect(ws.sent).toHaveLength(0);
  });

  it('still accepts a member (non-guest) ticket for chat conversations exactly as before', async () => {
    const chat = new InMemoryChatBridge();
    const { service } = createHuddle({ chat });
    const gateway = new HuddleGatewayCtor(service, ALLOW_ALL);
    const ws = await connectAndJoin(gateway, ticketFor('a@acme.com', 'channel:general'));
    expect(ws.byType('welcome')).toHaveLength(1);
    // Chat huddle create still posts the thread root.
    expect(chat.posts.map((p) => p.body)).toEqual(['🎧 Huddle started']);
  });
});

beforeAll(async () => {
  process.env.HUDDLE_SFU_NO_AUTOSTART = '1';
  ({ HuddleGateway: HuddleGatewayCtor } = await import('../../src/gateway'));
});
