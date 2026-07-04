import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  reactionUpdatedEvent,
  typingEvent,
  type Conversation,
  type ChatMessage,
} from '@email-platform/chat';

// ── Controllable in-process realtime hub + conversation store for the SSE route. ─────────────────
let listener: ((event: unknown) => void) | null = null;
const getConversationFn = vi.fn((_id: string): Promise<Conversation | null> =>
  Promise.resolve(null),
);
const listConversationsFn = vi.fn((_email: string): Promise<Conversation[]> => Promise.resolve([]));
const onlineEmailsFn = vi.fn((): string[] => []);
const currentActor = vi.fn();

vi.mock('@app/lib/session', () => ({
  getActor: () => currentActor(),
}));

vi.mock('@app/lib/platform', () => ({
  ensureSeeded: async () => undefined,
  platform: {
    chat: {
      subscribe: (fn: (event: unknown) => void) => {
        listener = fn;
        return () => {
          listener = null;
        };
      },
      getConversation: (id: string) => getConversationFn(id),
      listConversations: (email: string) => listConversationsFn(email),
      onlineEmails: () => onlineEmailsFn(),
    },
  },
}));

import { GET } from '@app/app/api/chats/stream/route';

/** Read whatever bytes are currently buffered in the SSE stream, decoded to text. */
async function drain(res: Response, ms = 20): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let out = '';
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const next = await Promise.race([
      reader.read(),
      new Promise<null>((r) => setTimeout(() => r(null), 5)),
    ]);
    if (next && !next.done && next.value) out += decoder.decode(next.value, { stream: true });
    if (next === null) break;
  }
  await reader.cancel();
  return out;
}

const memberChannel: Conversation = {
  id: 'channel:priv',
  kind: 'channel',
  name: 'priv',
  visibility: 'private',
  memberEmails: ['member@acme.com'],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const reactedMessage: ChatMessage = {
  id: 'msg1',
  conversationId: 'channel:priv',
  senderEmail: 'member@acme.com',
  body: 'hi',
  createdAt: '2026-01-01T00:00:00.000Z',
  reactions: { ':tada:': ['member@acme.com'] },
};

beforeEach(() => {
  listener = null;
  getConversationFn.mockReset();
  listConversationsFn.mockReset();
  onlineEmailsFn.mockReset();
  currentActor.mockReset();
  getConversationFn.mockResolvedValue(memberChannel);
  listConversationsFn.mockResolvedValue([memberChannel]);
  onlineEmailsFn.mockReturnValue([]);
});

describe('GET /api/chats/stream (typed envelope delivery)', () => {
  it('401 when unauthenticated', async () => {
    currentActor.mockReturnValue(null);
    const res = await GET(new Request('http://localhost/api/chats/stream'));
    expect(res.status).toBe(401);
  });

  it('delivers a reaction.updated envelope to a member of the conversation', async () => {
    currentActor.mockReturnValue({
      email: 'member@acme.com',
      userId: 'u',
      roles: [],
      phishingResistant: true,
    });
    const res = await GET(new Request('http://localhost/api/chats/stream'));
    expect(listener).toBeTypeOf('function');

    const envelope = reactionUpdatedEvent(
      { id: 'evt1', ts: '2026-01-01T00:00:01.000Z' },
      reactedMessage,
    );
    listener!(envelope);

    const body = await drain(res);
    expect(body).toContain('data: ');
    const dataLine = body.split('\n').find((l) => l.startsWith('data: '))!;
    const parsed = JSON.parse(dataLine.slice('data: '.length));
    expect(parsed.type).toBe('reaction.updated');
    expect(parsed.conversationId).toBe('channel:priv');
    expect(parsed.payload.message.id).toBe('msg1');
  });

  it('delivers a typing envelope to a channel member who is NOT the typer', async () => {
    // Recipient is a member; the typer is a DIFFERENT member the recipient can see.
    const twoMemberChannel: Conversation = {
      ...memberChannel,
      memberEmails: ['member@acme.com', 'ada@partner.com'],
    };
    getConversationFn.mockResolvedValue(twoMemberChannel);
    currentActor.mockReturnValue({
      email: 'member@acme.com',
      userId: 'u',
      roles: [],
      phishingResistant: true,
    });
    const res = await GET(new Request('http://localhost/api/chats/stream'));
    expect(listener).toBeTypeOf('function');

    listener!(
      typingEvent(
        { id: 'evt1', ts: '2026-01-01T00:00:01.000Z' },
        'channel:priv',
        'ada@partner.com',
        true,
      ),
    );

    const body = await drain(res);
    const dataLine = body.split('\n').find((l) => l.startsWith('data: '))!;
    const parsed = JSON.parse(dataLine.slice('data: '.length));
    expect(parsed.type).toBe('typing');
    expect(parsed.conversationId).toBe('channel:priv');
    expect(parsed.payload.userEmail).toBe('ada@partner.com');
    expect(parsed.payload.isTyping).toBe(true);
  });

  it('does NOT echo a typing envelope back to the typer themselves', async () => {
    getConversationFn.mockResolvedValue(memberChannel);
    // The signed-in user IS the typer.
    currentActor.mockReturnValue({
      email: 'member@acme.com',
      userId: 'u',
      roles: [],
      phishingResistant: true,
    });
    const res = await GET(new Request('http://localhost/api/chats/stream'));
    expect(listener).toBeTypeOf('function');

    listener!(
      typingEvent(
        { id: 'evt1', ts: '2026-01-01T00:00:01.000Z' },
        'channel:priv',
        'member@acme.com',
        true,
      ),
    );

    const body = await drain(res);
    // Filtered: the typer never receives their own typing signal.
    expect(body).not.toContain('data: ');
    expect(body).toContain(': connected');
  });

  it('filters the envelope out for a non-member of a private conversation', async () => {
    currentActor.mockReturnValue({
      email: 'stranger@acme.com',
      userId: 'u',
      roles: [],
      phishingResistant: true,
    });
    const res = await GET(new Request('http://localhost/api/chats/stream'));
    expect(listener).toBeTypeOf('function');

    const envelope = reactionUpdatedEvent(
      { id: 'evt1', ts: '2026-01-01T00:00:01.000Z' },
      reactedMessage,
    );
    listener!(envelope);

    const body = await drain(res);
    expect(body).not.toContain('data: ');
    // The connection comment is still sent — the stream is healthy, just filtered.
    expect(body).toContain(': connected');
  });
});
