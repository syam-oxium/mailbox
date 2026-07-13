import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createChat,
  dmId,
  canSee,
  isPublic,
  isMember,
  normalizeConversation,
  normalizeMessage,
  parseMentions,
  normalizeSidebarSection,
  validateSectionName,
  sanitizeBookmarkUrl,
  MAX_SECTION_NAME_LEN,
  FileChatRepo,
  InMemoryChatRepo,
  RandomIds,
  InProcessChatRealtime,
  InMemoryPresenceStore,
  type Clock,
  type ChatEventEnvelope,
  type Conversation,
  type ChatMessage,
  type SidebarSection,
} from '../../src/index';

/** A hand-advanced clock for deterministic time-based tests (presence TTL, read cursors). */
class FakeClock implements Clock {
  constructor(private ms: number) {}
  now(): Date {
    return new Date(this.ms);
  }
  advance(ms: number): void {
    this.ms += ms;
  }
  set(ms: number): void {
    this.ms = ms;
  }
}

describe('chat / domain (SYS-CHT-001)', () => {
  it('dmId is stable and order-independent (idempotent ensureDm key)', () => {
    expect(dmId('a@acme.com', 'b@acme.com')).toBe(dmId('b@acme.com', 'a@acme.com'));
    expect(dmId('A@ACME.com', 'b@acme.com')).toBe(dmId('a@acme.com', 'B@acme.com'));
    expect(dmId('a@acme.com', 'b@acme.com')).not.toBe(dmId('a@acme.com', 'c@acme.com'));
  });

  it('canSee: public channel visible to all; DM only to its members', () => {
    const chan: Conversation = {
      id: 'channel:general',
      kind: 'channel',
      name: 'general',
      memberEmails: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const dm: Conversation = {
      id: dmId('a@acme.com', 'b@acme.com'),
      kind: 'dm',
      memberEmails: ['a@acme.com', 'b@acme.com'],
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(canSee(chan, 'anyone@acme.com')).toBe(true);
    expect(canSee(dm, 'A@acme.com')).toBe(true);
    expect(canSee(dm, 'c@acme.com')).toBe(false);
  });
});

describe('chat / service (SYS-CHT-001)', () => {
  it('creates a channel, sends and lists messages', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('random', 'me@acme.com');
    expect(chan.kind).toBe('channel');
    expect(chan.memberEmails).toEqual([]);

    await service.sendMessage(chan.id, 'me@acme.com', '  hello  ');
    await service.sendMessage(chan.id, 'you@acme.com', 'hi back');
    const msgs = await service.listMessages(chan.id);
    expect(msgs.map((m) => m.body)).toEqual(['hello', 'hi back']);
    expect(msgs[0]?.senderEmail).toBe('me@acme.com');
  });

  it('rejects an empty message body and an empty channel name', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    await expect(service.sendMessage(chan.id, 'me@acme.com', '   ')).rejects.toThrow(/body/);
    await expect(service.createChannel('  ', 'me@acme.com')).rejects.toThrow(/name/);
  });

  it('ensureDm is idempotent regardless of argument order', async () => {
    const { service } = createChat();
    const first = await service.ensureDm('a@acme.com', 'b@acme.com');
    const second = await service.ensureDm('b@acme.com', 'a@acme.com');
    expect(second.id).toBe(first.id);
    const listed = await service.listConversations('a@acme.com');
    expect(listed.filter((c) => c.kind === 'dm')).toHaveLength(1);
  });

  it('a non-member cannot post into a private DM (sender is authorized)', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    // A member may post; an outsider (guessing the deterministic dm id) may not.
    await expect(service.sendMessage(dm.id, 'a@acme.com', 'hi')).resolves.toBeTruthy();
    await expect(service.sendMessage(dm.id, 'intruder@acme.com', 'sneaky')).rejects.toThrow();
    const msgs = await service.listMessages(dm.id);
    expect(msgs.map((m) => m.senderEmail)).toEqual(['a@acme.com']);
  });

  it('ensureDm rejects a self-DM', async () => {
    const { service } = createChat();
    await expect(service.ensureDm('me@acme.com', 'ME@acme.com')).rejects.toThrow(/yourself/);
  });

  it('listConversations scopes DMs to their members but shows public channels', async () => {
    const { service } = createChat();
    await service.createChannel('general', 'me@acme.com');
    await service.ensureDm('a@acme.com', 'b@acme.com');
    const forA = await service.listConversations('a@acme.com');
    const forC = await service.listConversations('c@acme.com');
    expect(forA.some((c) => c.kind === 'dm')).toBe(true);
    expect(forC.some((c) => c.kind === 'dm')).toBe(false);
    expect(forC.some((c) => c.kind === 'channel')).toBe(true);
  });

  it('ensureDefaultChannels seeds #general once (idempotent)', async () => {
    const { service } = createChat();
    await service.ensureDefaultChannels();
    await service.ensureDefaultChannels();
    const channels = (await service.listConversations('me@acme.com')).filter(
      (c) => c.kind === 'channel',
    );
    expect(channels).toHaveLength(1);
    expect(channels[0]?.name).toBe('general');
  });
});

describe('chat / sendSystemMessage — huddle lifecycle posts bypass canSee', () => {
  it('posts a system message into a DM where `system` is NOT a member (sendMessage would reject)', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    // Baseline: the plain send gate rejects the non-member `system` sender — this is exactly why huddles
    // in DMs used to fail before `sendSystemMessage` existed.
    await expect(service.sendMessage(dm.id, 'system', '🎧 Huddle started')).rejects.toThrow();
    // The system path posts it anyway (the huddle was already authorized at ticket mint).
    const msg = await service.sendSystemMessage(dm.id, '🎧 Huddle started');
    expect(msg.senderEmail).toBe('system');
    const msgs = await service.listMessages(dm.id);
    expect(msgs.map((m) => m.senderEmail)).toEqual(['system']);
    expect(msgs.map((m) => m.body)).toEqual(['🎧 Huddle started']);
  });

  it('posts a system message into a PRIVATE channel where `system` is NOT a member', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('secret-room', 'me@acme.com', {
      visibility: 'private',
    });
    await expect(service.sendMessage(chan.id, 'system', 'Huddle ended (2m 5s)')).rejects.toThrow();
    const msg = await service.sendSystemMessage(chan.id, '  Huddle ended (2m 5s)  ');
    expect(msg.senderEmail).toBe('system');
    // Body is sanitized/trimmed like any message.
    expect(msg.body).toBe('Huddle ended (2m 5s)');
  });

  it('still posts into a public channel (unchanged behavior)', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('planning', 'me@acme.com');
    const msg = await service.sendSystemMessage(chan.id, '🎧 Huddle started');
    expect(msg.senderEmail).toBe('system');
  });

  it('rejects an empty body and a missing conversation', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    await expect(service.sendSystemMessage(dm.id, '   ')).rejects.toThrow(/body/);
    await expect(service.sendSystemMessage('channel:does-not-exist', 'hi')).rejects.toThrow();
  });

  it('publishes a message.created envelope so the lifecycle line appears live', async () => {
    const { service, realtime } = createChat({ realtime: new InProcessChatRealtime() });
    const events: ChatEventEnvelope[] = [];
    const unsubscribe = realtime.subscribe((e) => events.push(e));
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    await service.sendSystemMessage(dm.id, '🎧 Huddle started');
    unsubscribe();
    expect(events.some((e) => e.type === 'message.created')).toBe(true);
  });
});

describe('chat / realtime (SYS-CHT-001)', () => {
  it('sendMessage publishes a message.created envelope; unsubscribe stops delivery', async () => {
    const { service, realtime } = createChat({ realtime: new InProcessChatRealtime() });
    const received: ChatEventEnvelope[] = [];
    const unsubscribe = service.subscribe((e) => received.push(e));

    const chan = await service.createChannel('general', 'me@acme.com');
    await service.sendMessage(chan.id, 'me@acme.com', 'live');
    expect(received).toHaveLength(1);
    const evt = received[0] as ChatEventEnvelope<{ message: ChatMessage }>;
    expect(evt.v).toBe(1);
    expect(evt.type).toBe('message.created');
    expect(evt.conversationId).toBe(chan.id);
    expect(evt.id).toBeTruthy();
    expect(evt.ts).toBeTruthy();
    expect(evt.payload.message.body).toBe('live');

    unsubscribe();
    await service.sendMessage(chan.id, 'me@acme.com', 'silent');
    expect(received).toHaveLength(1);
    // The shared realtime instance is the same one the service publishes through.
    expect(realtime).toBeInstanceOf(InProcessChatRealtime);
  });
});

describe('chat / domain back-compat + helpers (Phase 0)', () => {
  it('normalizeConversation fills defaults for a legacy channel (no new keys)', () => {
    const legacy: Conversation = {
      id: 'channel:general',
      kind: 'channel',
      name: 'general',
      memberEmails: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const n = normalizeConversation(legacy);
    expect(n.visibility).toBe('public');
    expect(n.archivedAt).toBeNull();
    // Legacy #general stays visible to everyone.
    expect(isPublic(n)).toBe(true);
    expect(canSee(n, 'anyone@acme.com')).toBe(true);
  });

  it('normalizeMessage fills defaults and blanks a soft-deleted body on read', () => {
    const legacy: ChatMessage = {
      id: 'msg-1',
      conversationId: 'c1',
      senderEmail: 'me@acme.com',
      body: 'hello',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const n = normalizeMessage(legacy);
    expect(n.reactions).toEqual({});
    expect(n.editedAt).toBeNull();
    expect(n.deletedAt).toBeNull();
    expect(n.threadParentId).toBeNull();
    expect(n.replyCount).toBe(0);
    expect(n.mentions).toEqual([]);
    expect(n.attachments).toEqual([]);
    // A legacy row has no `format` key; it deserializes as plain text.
    expect(n.format).toBe('text');

    const deleted = normalizeMessage({ ...legacy, deletedAt: '2026-01-02T00:00:00.000Z' });
    expect(deleted.body).toBe('');
  });

  it('normalizeMessage preserves an explicit html format', () => {
    const html: ChatMessage = {
      id: 'msg-html',
      conversationId: 'c1',
      senderEmail: 'me@acme.com',
      body: '<strong>hi</strong>',
      format: 'html',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(normalizeMessage(html).format).toBe('html');
  });

  it('sendMessage stores format:html spread-guarded (text sends store no key)', async () => {
    const { service } = createChat();
    await service.ensureDefaultChannels();
    const plain = await service.sendMessage('channel:general', 'me@acme.com', 'hello');
    expect(plain.format).toBeUndefined();
    const rich = await service.sendMessage('channel:general', 'me@acme.com', '<em>hi</em>', {
      format: 'html',
    });
    expect(rich.format).toBe('html');
  });

  it('normalizeMessage defaults each attachment kind to file and preserves explicit kinds, immutably', () => {
    const raw: ChatMessage = {
      id: 'm1',
      conversationId: 'c1',
      senderEmail: 'a@acme.com',
      body: 'hi',
      createdAt: '2026-01-01T00:00:00.000Z',
      attachments: [
        {
          id: 'att_1',
          filename: 'f.pdf',
          contentType: 'application/pdf',
          size: 10,
          storageKey: 'att_k1',
        },
        {
          id: 'att_2',
          filename: 'v.webm',
          contentType: 'audio/webm',
          size: 20,
          storageKey: 'att_k2',
          kind: 'voice',
        },
      ],
    };
    const n = normalizeMessage(raw);
    expect(n.attachments?.[0]?.kind).toBe('file'); // legacy attachment (no kind) => file
    expect(n.attachments?.[1]?.kind).toBe('voice'); // explicit kind preserved
    // Immutability: the input array + its objects are untouched; a new array of new objects comes out.
    expect(raw.attachments?.[0]).not.toHaveProperty('kind');
    expect(n.attachments).not.toBe(raw.attachments);
    expect(n.attachments?.[0]).not.toBe(raw.attachments?.[0]);
  });

  it('sendMessage allows an empty body with attachments, but still rejects a truly empty message', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('files', 'me@acme.com');
    const msg = await service.sendMessage(chan.id, 'me@acme.com', '   ', {
      attachments: [
        {
          id: 'att_a',
          filename: 'p.png',
          contentType: 'image/png',
          size: 3,
          storageKey: 'att_k',
          kind: 'image',
        },
      ],
    });
    expect(msg.body).toBe('');
    expect(msg.attachments?.length).toBe(1);
    await expect(service.sendMessage(chan.id, 'me@acme.com', '   ')).rejects.toThrow(
      /body|attachment/,
    );
  });

  it('getMessageForViewer returns a message only to someone who can see its conversation', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    const msg = await service.sendMessage(dm.id, 'a@acme.com', 'secret');
    expect((await service.getMessageForViewer(msg.id, 'b@acme.com'))?.id).toBe(msg.id); // member
    expect(await service.getMessageForViewer(msg.id, 'intruder@acme.com')).toBeNull(); // non-member
    expect(await service.getMessageForViewer('msg_nope', 'a@acme.com')).toBeNull(); // missing
  });

  it('realtime message events strip the server-only storageKey (never leaked to the wire)', async () => {
    const { service } = createChat({ realtime: new InProcessChatRealtime() });
    const received: ChatEventEnvelope[] = [];
    service.subscribe((e) => received.push(e));
    const chan = await service.createChannel('files', 'me@acme.com');
    await service.sendMessage(chan.id, 'me@acme.com', '', {
      attachments: [
        {
          id: 'att_a',
          filename: 'p.png',
          contentType: 'image/png',
          size: 3,
          storageKey: 'att_secret',
          kind: 'image',
        },
      ],
    });
    const created = received.find((e) => e.type === 'message.created') as ChatEventEnvelope<{
      message: ChatMessage;
    }>;
    const att = created.payload.message.attachments?.[0];
    expect(att?.id).toBe('att_a'); // the id (used to build the serve URL) is preserved
    expect(att?.storageKey).toBeUndefined(); // the blob key is NEVER on the wire
    expect(JSON.stringify(created)).not.toContain('att_secret'); // no trace anywhere in the envelope
  });

  it('isPublic/isMember/canSee matrix incl legacy public, explicit private', () => {
    const legacyPublic: Conversation = {
      id: 'c:leg',
      kind: 'channel',
      memberEmails: [],
      createdAt: 't',
    };
    const priv: Conversation = {
      id: 'c:priv',
      kind: 'channel',
      memberEmails: ['a@acme.com'],
      visibility: 'private',
      createdAt: 't',
    };
    expect(isPublic(legacyPublic)).toBe(true);
    expect(canSee(legacyPublic, 'z@acme.com')).toBe(true);
    expect(isPublic(priv)).toBe(false);
    expect(isMember(priv, 'A@acme.com')).toBe(true);
    expect(canSee(priv, 'b@acme.com')).toBe(false);
  });

  it('parseMentions resolves emails/handles + channel/here sentinels, de-duped', () => {
    const roster = [
      { email: 'Alice@acme.com', handle: 'alice' },
      { email: 'bob@acme.com', handle: 'bob' },
    ];
    const out = parseMentions(
      'hey @alice and @bob@acme.com and @channel @here @alice @ghost',
      roster,
    );
    expect(out).toEqual(['alice@acme.com', 'bob@acme.com', 'channel', 'here']);
  });
});

describe('chat / reactions (Phase 1)', () => {
  it('toggles a reaction on/off and publishes reaction.updated', async () => {
    const { service } = createChat();
    const events: ChatEventEnvelope[] = [];
    service.subscribe((e) => events.push(e));
    const chan = await service.createChannel('general', 'me@acme.com');
    const msg = await service.sendMessage(chan.id, 'me@acme.com', 'react to me');

    const added = await service.addReaction(chan.id, msg.id, '👍', 'you@acme.com');
    expect(added.reactions).toEqual({ '👍': ['you@acme.com'] });
    // idempotent add
    const again = await service.addReaction(chan.id, msg.id, '👍', 'you@acme.com');
    expect(again.reactions).toEqual({ '👍': ['you@acme.com'] });
    const removed = await service.removeReaction(chan.id, msg.id, '👍', 'you@acme.com');
    expect(removed.reactions).toEqual({});

    expect(events.some((e) => e.type === 'reaction.updated')).toBe(true);
  });
});

describe('chat / channel management (Phase 1)', () => {
  it('rename / topic / archive by a member, publishing conversation.updated', async () => {
    const { service } = createChat();
    const events: ChatEventEnvelope[] = [];
    const chan = await service.createChannel('random', 'owner@acme.com', { visibility: 'private' });
    service.subscribe((e) => events.push(e));

    const renamed = await service.renameChannel(chan.id, 'renamed', 'owner@acme.com');
    expect(renamed.name).toBe('renamed');
    const topped = await service.setTopic(chan.id, 'the topic', 'owner@acme.com');
    expect(topped.topic).toBe('the topic');
    const archived = await service.archiveChannel(chan.id, 'owner@acme.com');
    expect(archived.archivedAt).toBeTruthy();
    const unarchived = await service.unarchiveChannel(chan.id, 'owner@acme.com');
    expect(unarchived.archivedAt).toBeNull();

    expect(events.filter((e) => e.type === 'conversation.updated').length).toBeGreaterThanOrEqual(
      4,
    );
  });

  it('setVisibility public→private snapshots current viewers into memberEmails', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('open', 'owner@acme.com'); // public, empty members
    const now = await service.setVisibility(chan.id, 'private', 'owner@acme.com', [
      'a@acme.com',
      'b@acme.com',
    ]);
    expect(now.visibility).toBe('private');
    expect(now.memberEmails).toEqual(['a@acme.com', 'b@acme.com', 'owner@acme.com']);
    // now gated
    expect(canSee(now, 'stranger@acme.com')).toBe(false);
    expect(canSee(now, 'a@acme.com')).toBe(true);
  });

  it('join (public, idempotent) / addMembers / removeMember / leave', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('open', 'owner@acme.com'); // public
    const joined = await service.joinChannel(chan.id, 'joiner@acme.com');
    expect(joined.memberEmails).toContain('joiner@acme.com');
    const joinedAgain = await service.joinChannel(chan.id, 'joiner@acme.com');
    expect(joinedAgain.memberEmails.filter((m) => m === 'joiner@acme.com')).toHaveLength(1);

    const added = await service.addMembers(
      chan.id,
      ['x@acme.com', 'y@acme.com'],
      'joiner@acme.com',
    );
    expect(added.memberEmails).toEqual(expect.arrayContaining(['x@acme.com', 'y@acme.com']));
    const removed = await service.removeMember(chan.id, 'x@acme.com', 'joiner@acme.com');
    expect(removed.memberEmails).not.toContain('x@acme.com');
    const left = await service.leaveChannel(chan.id, 'joiner@acme.com');
    expect(left.memberEmails).not.toContain('joiner@acme.com');

    // join denied on a private channel
    const priv = await service.createChannel('secret', 'owner@acme.com', { visibility: 'private' });
    await expect(service.joinChannel(priv.id, 'nope@acme.com')).rejects.toThrow();
  });
});

describe('chat / edit + soft delete (Phase 1)', () => {
  it('author can edit; non-author cannot; soft delete blanks body', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    const msg = await service.sendMessage(chan.id, 'me@acme.com', 'original');

    await expect(service.editMessage(msg.id, 'other@acme.com', 'hax')).rejects.toThrow();
    const edited = await service.editMessage(msg.id, 'me@acme.com', 'edited');
    expect(edited.body).toBe('edited');
    expect(edited.editedAt).toBeTruthy();

    await expect(service.deleteMessage(msg.id, 'other@acme.com')).rejects.toThrow();
    const deleted = await service.deleteMessage(msg.id, 'me@acme.com');
    expect(deleted.deletedAt).toBeTruthy();
    expect(deleted.body).toBe('');
  });
});

describe('chat / threads (Phase 1)', () => {
  it('replyInThread bumps parent counts; listThread + topLevelOnly filter', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    const parent = await service.sendMessage(chan.id, 'me@acme.com', 'parent');
    await service.replyInThread(parent.id, 'you@acme.com', 'reply 1');
    await service.replyInThread(parent.id, 'me@acme.com', 'reply 2');

    const thread = await service.listThread(parent.id);
    expect(thread.map((m) => m.body)).toEqual(['reply 1', 'reply 2']);

    const topLevel = await service.listMessages(chan.id, undefined, { topLevelOnly: true });
    expect(topLevel.map((m) => m.body)).toEqual(['parent']);

    const bumped = (await service.listMessages(chan.id)).find((m) => m.id === parent.id);
    expect(bumped?.replyCount).toBe(2);
    expect(bumped?.lastReplyAt).toBeTruthy();
  });
});

describe('chat / read state + unread summary (Phase 2)', () => {
  it('unread counts messages from others after the read cursor; markRead zeroes it', async () => {
    const clock = new FakeClock(Date.parse('2026-07-01T00:00:00.000Z'));
    const { service } = createChat({ clock });
    const chan = await service.createChannel('general', 'me@acme.com');

    // Two messages from another sender, one from me (mine never counts as unread).
    clock.advance(1000);
    await service.sendMessage(chan.id, 'you@acme.com', 'hello 1');
    clock.advance(1000);
    await service.sendMessage(chan.id, 'you@acme.com', 'hello 2');
    clock.advance(1000);
    await service.sendMessage(chan.id, 'me@acme.com', 'my own line');

    const before = await service.getUnreadSummary('me@acme.com');
    const mine = before.find((s) => s.conversationId === chan.id);
    expect(mine?.unread).toBe(2);
    expect(mine?.mentions).toBe(0);
    expect(mine?.lastMessageAt).toBe('2026-07-01T00:00:03.000Z');

    clock.advance(1000);
    await service.markRead(chan.id, 'me@acme.com');
    const after = await service.getUnreadSummary('me@acme.com');
    expect(after.find((s) => s.conversationId === chan.id)?.unread).toBe(0);
  });

  it('mentions are a subset of unread (direct @mention and the channel/here sentinels)', async () => {
    const clock = new FakeClock(Date.parse('2026-07-01T00:00:00.000Z'));
    const { service } = createChat({ clock });
    const chan = await service.createChannel('general', 'boss@acme.com');

    clock.advance(1000);
    await service.sendMessage(chan.id, 'boss@acme.com', 'no mention here');
    clock.advance(1000);
    await service.sendMessage(chan.id, 'boss@acme.com', 'hey @me', {
      mentions: ['me@acme.com'],
    });
    clock.advance(1000);
    await service.sendMessage(chan.id, 'boss@acme.com', 'everyone @channel', {
      mentions: ['channel'],
    });

    const summary = await service.getUnreadSummary('me@acme.com');
    const mine = summary.find((s) => s.conversationId === chan.id);
    expect(mine?.unread).toBe(3);
    expect(mine?.mentions).toBe(2); // the @me and the @channel, not the plain line
  });

  it('markUnread from a message re-counts it and everything after as unread', async () => {
    const clock = new FakeClock(Date.parse('2026-07-01T00:00:00.000Z'));
    const { service } = createChat({ clock });
    const chan = await service.createChannel('general', 'me@acme.com');
    clock.advance(1000);
    const m1 = await service.sendMessage(chan.id, 'you@acme.com', 'first');
    clock.advance(1000);
    await service.sendMessage(chan.id, 'you@acme.com', 'second');

    clock.advance(1000);
    await service.markRead(chan.id, 'me@acme.com');
    expect((await service.getUnreadSummary('me@acme.com'))[0]?.unread).toBe(0);

    await service.markUnread(chan.id, 'me@acme.com', m1.id);
    expect(
      (await service.getUnreadSummary('me@acme.com')).find((s) => s.conversationId === chan.id)
        ?.unread,
    ).toBe(2);
  });

  it('a muted conversation still reports unread/mention counts (UI decides the badge)', async () => {
    const clock = new FakeClock(Date.parse('2026-07-01T00:00:00.000Z'));
    const { service } = createChat({ clock });
    const chan = await service.createChannel('general', 'me@acme.com');
    await service.setMuted(chan.id, 'me@acme.com', true);
    clock.advance(1000);
    await service.sendMessage(chan.id, 'you@acme.com', 'ping', { mentions: ['me@acme.com'] });

    const mine = (await service.getUnreadSummary('me@acme.com')).find(
      (s) => s.conversationId === chan.id,
    );
    expect(mine?.unread).toBe(1);
    expect(mine?.mentions).toBe(1);
  });

  it('markRead rejects a non-member of a private DM', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    await expect(service.markRead(dm.id, 'intruder@acme.com')).rejects.toThrow();
  });

  it('a soft-deleted message is excluded from unread counts', async () => {
    const clock = new FakeClock(Date.parse('2026-07-01T00:00:00.000Z'));
    const { service } = createChat({ clock });
    const chan = await service.createChannel('general', 'me@acme.com');
    clock.advance(1000);
    const m = await service.sendMessage(chan.id, 'you@acme.com', 'delete me');
    await service.deleteMessage(m.id, 'you@acme.com');
    const mine = (await service.getUnreadSummary('me@acme.com')).find(
      (s) => s.conversationId === chan.id,
    );
    expect(mine?.unread).toBe(0);
  });
});

describe('chat / typing (Phase 3, ephemeral)', () => {
  it('setTyping publishes a typing envelope scoped to the conversation', async () => {
    const { service } = createChat();
    const events: ChatEventEnvelope[] = [];
    service.subscribe((e) => events.push(e));
    const chan = await service.createChannel('general', 'me@acme.com');

    await service.setTyping(chan.id, 'me@acme.com', true);
    const typing = events.find((e) => e.type === 'typing') as
      | ChatEventEnvelope<{ conversationId: string; userEmail: string; isTyping: boolean }>
      | undefined;
    expect(typing).toBeTruthy();
    expect(typing?.conversationId).toBe(chan.id);
    expect(typing?.payload.userEmail).toBe('me@acme.com');
    expect(typing?.payload.isTyping).toBe(true);
  });

  it('setTyping rejects a non-member of a private DM', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    await expect(service.setTyping(dm.id, 'intruder@acme.com', true)).rejects.toThrow();
  });
});

describe('chat / presence (Phase 3, ephemeral)', () => {
  it('heartbeat marks the user online and publishes presence once on the offline→online edge', async () => {
    const clock = new FakeClock(Date.parse('2026-07-01T00:00:00.000Z'));
    const { service } = createChat({ clock, presence: new InMemoryPresenceStore(clock) });
    const events: ChatEventEnvelope[] = [];
    service.subscribe((e) => events.push(e));

    expect(service.isOnline('me@acme.com')).toBe(false);
    await service.heartbeat('me@acme.com');
    expect(service.isOnline('me@acme.com')).toBe(true);
    expect(service.onlineEmails()).toContain('me@acme.com');

    const presence = events.filter((e) => e.type === 'presence');
    expect(presence).toHaveLength(1);
    expect(
      (presence[0] as ChatEventEnvelope<{ userEmail: string; online: boolean }>).payload,
    ).toEqual({ userEmail: 'me@acme.com', online: true });

    // A second heartbeat while still online does NOT re-publish presence.
    clock.advance(1000);
    await service.heartbeat('me@acme.com');
    expect(events.filter((e) => e.type === 'presence')).toHaveLength(1);
  });

  it('reports offline once the heartbeat is older than the TTL (fake clock)', async () => {
    const clock = new FakeClock(Date.parse('2026-07-01T00:00:00.000Z'));
    const presence = new InMemoryPresenceStore(clock, 45_000);
    const { service } = createChat({ clock, presence });

    await service.heartbeat('me@acme.com');
    expect(service.isOnline('me@acme.com')).toBe(true);

    clock.advance(44_999);
    expect(service.isOnline('me@acme.com')).toBe(true); // still within TTL

    clock.advance(2);
    expect(service.isOnline('me@acme.com')).toBe(false); // past TTL
    expect(service.onlineEmails()).not.toContain('me@acme.com');
  });
});

let dirs: string[] = [];
let seq = 0;
function tmpDir(): string {
  seq += 1;
  const d = join(tmpdir(), `ep-cht-${process.pid}-${seq}`);
  dirs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dirs) await fs.rm(d, { recursive: true, force: true });
  dirs = [];
});

describe('chat / FileChatRepo round-trip', () => {
  it('persists conversations and messages across instances (survives a restart)', async () => {
    const dir = tmpDir();
    const repo = new FileChatRepo(dir);
    const chan: Conversation = {
      id: 'channel:general',
      kind: 'channel',
      name: 'general',
      memberEmails: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    await repo.saveConversation(chan);
    await repo.saveMessage({
      id: 'msg-1',
      conversationId: 'channel:general',
      senderEmail: 'me@acme.com',
      body: 'persist me',
      createdAt: '2026-01-01T00:00:01.000Z',
    });

    const reopened = new FileChatRepo(dir);
    expect((await reopened.getConversation('channel:general'))?.name).toBe('general');
    const msgs = await reopened.listMessages('channel:general');
    expect(msgs).toHaveLength(1);
    expect(msgs[0]?.body).toBe('persist me');
  });

  it('listMessages honours the limit (most recent N)', async () => {
    const repo = new FileChatRepo(tmpDir());
    for (let i = 1; i <= 3; i += 1) {
      await repo.saveMessage({
        id: `msg-${i}`,
        conversationId: 'c1',
        senderEmail: 'me@acme.com',
        body: `m${i}`,
        createdAt: `2026-01-01T00:00:0${i}.000Z`,
      });
    }
    const last2 = await repo.listMessages('c1', 2);
    expect(last2.map((m) => m.body)).toEqual(['m2', 'm3']);
  });

  it('starts empty when the files are absent', async () => {
    const repo = new FileChatRepo(tmpDir());
    expect(await repo.listConversations('me@acme.com')).toEqual([]);
    expect(await repo.listMessages('c1')).toEqual([]);
  });

  it('loads a legacy JSON row (no new keys) with correct defaults via normalize*', async () => {
    const dir = tmpDir();
    await fs.mkdir(dir, { recursive: true });
    // Hand-write a legacy-shaped conversations + messages file (none of the Phase-0 keys present).
    await fs.writeFile(
      join(dir, 'chat-conversations.json'),
      JSON.stringify([
        {
          id: 'channel:general',
          kind: 'channel',
          name: 'general',
          memberEmails: [],
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ]),
    );
    await fs.writeFile(
      join(dir, 'chat-messages.json'),
      JSON.stringify([
        {
          id: 'msg-1',
          conversationId: 'channel:general',
          senderEmail: 'me@acme.com',
          body: 'legacy line',
          createdAt: '2026-01-01T00:00:01.000Z',
        },
      ]),
    );

    const repo = new FileChatRepo(dir);
    const conv = await repo.getConversation('channel:general');
    expect(conv?.visibility).toBe('public');
    expect(conv?.archivedAt).toBeNull();
    expect(canSee(conv as Conversation, 'anyone@acme.com')).toBe(true);

    const msg = await repo.getMessage('msg-1');
    expect(msg?.reactions).toEqual({});
    expect(msg?.threadParentId).toBeNull();
    expect(msg?.replyCount).toBe(0);
    expect((await repo.listMessages('channel:general'))[0]?.body).toBe('legacy line');
  });

  it('user-state store round-trips starring across instances + writes version sentinel', async () => {
    const dir = tmpDir();
    const repo = new FileChatRepo(dir);
    await repo.saveUserState({
      userEmail: 'Me@acme.com',
      conversationId: 'channel:general',
      starred: true,
    });

    const reopened = new FileChatRepo(dir);
    const state = await reopened.getUserState('me@acme.com', 'channel:general');
    expect(state?.starred).toBe(true);
    expect(await reopened.listUserStates('me@acme.com')).toHaveLength(1);

    const version = JSON.parse(await fs.readFile(join(dir, 'chat-store-version.json'), 'utf8'));
    expect(version).toEqual({ version: 2 });
  });

  it('setStarred via the service persists to the user-state store', async () => {
    const dir = tmpDir();
    const { service } = createChat({ repo: new FileChatRepo(dir) });
    await service.setStarred('channel:general', 'me@acme.com', true);
    const reopened = new FileChatRepo(dir);
    expect((await reopened.getUserState('me@acme.com', 'channel:general'))?.starred).toBe(true);
  });
});

describe('chat / sidebar sections (custom, per-user)', () => {
  it('validateSectionName trims, rejects empty, and caps length', () => {
    expect(validateSectionName('  Team  ')).toBe('Team');
    expect(validateSectionName('   ')).toBeNull();
    expect(validateSectionName('')).toBeNull();
    expect(validateSectionName('x'.repeat(80))).toHaveLength(MAX_SECTION_NAME_LEN);
  });

  it('normalizeSidebarSection defaults collapsed to false (legacy row loads unchanged)', () => {
    const legacy: SidebarSection = { id: 's1', userEmail: 'me@acme.com', name: 'Team', order: 0 };
    expect(normalizeSidebarSection(legacy).collapsed).toBe(false);
    expect(normalizeSidebarSection({ ...legacy, collapsed: true }).collapsed).toBe(true);
  });

  it('creates sections with ascending order and lists them sorted by order', async () => {
    const { service } = createChat();
    const team = await service.createSidebarSection('me@acme.com', '  Team  ');
    const projects = await service.createSidebarSection('me@acme.com', 'Projects');
    expect(team.name).toBe('Team'); // trimmed
    expect(team.order).toBe(0);
    expect(projects.order).toBe(1);
    expect(team.collapsed).toBe(false);
    const listed = await service.listSidebarSections('me@acme.com');
    expect(listed.map((s) => s.name)).toEqual(['Team', 'Projects']);
  });

  it('sections are per-user (another user sees none)', async () => {
    const { service } = createChat();
    await service.createSidebarSection('me@acme.com', 'Team');
    expect(await service.listSidebarSections('other@acme.com')).toEqual([]);
    // Casing of the owner email does not matter (normalized).
    expect(await service.listSidebarSections('ME@acme.com')).toHaveLength(1);
  });

  it('rejects an empty section name on create and rename', async () => {
    const { service } = createChat();
    await expect(service.createSidebarSection('me@acme.com', '   ')).rejects.toThrow(/name/);
    const s = await service.createSidebarSection('me@acme.com', 'Team');
    await expect(service.renameSidebarSection('me@acme.com', s.id, ' ')).rejects.toThrow(/name/);
  });

  it('rename / collapse throw NotFound for an unknown section', async () => {
    const { service } = createChat();
    await expect(service.renameSidebarSection('me@acme.com', 'nope', 'X')).rejects.toThrow();
    await expect(service.setSidebarSectionCollapsed('me@acme.com', 'nope', true)).rejects.toThrow();
  });

  it('renames and toggles collapse immutably', async () => {
    const { service } = createChat();
    const s = await service.createSidebarSection('me@acme.com', 'Team');
    const renamed = await service.renameSidebarSection('me@acme.com', s.id, 'Squad');
    expect(renamed.name).toBe('Squad');
    const collapsed = await service.setSidebarSectionCollapsed('me@acme.com', s.id, true);
    expect(collapsed.collapsed).toBe(true);
    const listed = await service.listSidebarSections('me@acme.com');
    expect(listed[0]).toMatchObject({ name: 'Squad', collapsed: true });
  });

  it('moveConversationToSection files a conversation and null moves it back', async () => {
    const { service } = createChat();
    const section = await service.createSidebarSection('me@acme.com', 'Team');
    await service.moveConversationToSection('me@acme.com', 'channel:general', section.id);
    expect((await service.getUserState('channel:general', 'me@acme.com'))?.sectionId).toBe(
      section.id,
    );
    await service.moveConversationToSection('me@acme.com', 'channel:general', null);
    expect((await service.getUserState('channel:general', 'me@acme.com'))?.sectionId).toBeNull();
  });

  it('moveConversationToSection rejects a non-existent section', async () => {
    const { service } = createChat();
    await expect(
      service.moveConversationToSection('me@acme.com', 'channel:general', 'ghost'),
    ).rejects.toThrow();
    // A section owned by ANOTHER user is not valid for me either.
    const other = await service.createSidebarSection('other@acme.com', 'Theirs');
    await expect(
      service.moveConversationToSection('me@acme.com', 'channel:general', other.id),
    ).rejects.toThrow();
  });

  it('deleteSidebarSection clears membership on every conversation that pointed at it', async () => {
    const { service } = createChat();
    const section = await service.createSidebarSection('me@acme.com', 'Team');
    await service.moveConversationToSection('me@acme.com', 'channel:general', section.id);
    await service.moveConversationToSection('me@acme.com', 'channel:random', section.id);
    await service.deleteSidebarSection('me@acme.com', section.id);
    expect(await service.listSidebarSections('me@acme.com')).toEqual([]);
    // Both conversations are moved back to their default group (sectionId cleared).
    expect((await service.getUserState('channel:general', 'me@acme.com'))?.sectionId).toBeNull();
    expect((await service.getUserState('channel:random', 'me@acme.com'))?.sectionId).toBeNull();
  });

  it('deleteSidebarSection is a no-op for an unknown section', async () => {
    const { service } = createChat();
    await service.createSidebarSection('me@acme.com', 'Team');
    await expect(service.deleteSidebarSection('me@acme.com', 'ghost')).resolves.toBeUndefined();
    expect(await service.listSidebarSections('me@acme.com')).toHaveLength(1);
  });

  it('FileChatRepo persists sections across instances (survives a restart)', async () => {
    const dir = tmpDir();
    const { service } = createChat({ repo: new FileChatRepo(dir) });
    const section = await service.createSidebarSection('Me@acme.com', 'Team');
    await service.setSidebarSectionCollapsed('me@acme.com', section.id, true);

    const reopened = createChat({ repo: new FileChatRepo(dir) }).service;
    const listed = await reopened.listSidebarSections('me@acme.com');
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ name: 'Team', collapsed: true, userEmail: 'me@acme.com' });
  });
});

describe('chat / pins (conversation-shared, §4.1)', () => {
  it('normalizeConversation defaults pinnedMessageIds to [] (legacy row loads unchanged)', () => {
    const legacy: Conversation = {
      id: 'channel:general',
      kind: 'channel',
      name: 'general',
      memberEmails: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(normalizeConversation(legacy).pinnedMessageIds).toEqual([]);
  });

  it('pins a message (any member, not author-only) and lists it; re-pin is idempotent', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'author@acme.com');
    const m = await service.sendMessage(chan.id, 'author@acme.com', 'pin me');
    // A DIFFERENT member (not the author) may pin — canSee, not author-gated.
    const updated = await service.pinMessage(chan.id, m.id, 'reader@acme.com');
    expect(updated.pinnedMessageIds).toEqual([m.id]);
    // Re-pinning the same id is a dedup no-op.
    const again = await service.pinMessage(chan.id, m.id, 'reader@acme.com');
    expect(again.pinnedMessageIds).toEqual([m.id]);
    const pinned = await service.listPinnedMessages(chan.id);
    expect(pinned.map((p) => p.id)).toEqual([m.id]);
  });

  it('unpin removes the id and is idempotent for an already-unpinned message', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    const m = await service.sendMessage(chan.id, 'me@acme.com', 'x');
    await service.pinMessage(chan.id, m.id, 'me@acme.com');
    const unpinned = await service.unpinMessage(chan.id, m.id, 'me@acme.com');
    expect(unpinned.pinnedMessageIds).toEqual([]);
    // Unpinning again is a no-op.
    expect((await service.unpinMessage(chan.id, m.id, 'me@acme.com')).pinnedMessageIds).toEqual([]);
  });

  it('a non-member cannot pin into a private DM (canSee gate)', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    const m = await service.sendMessage(dm.id, 'a@acme.com', 'private');
    await expect(service.pinMessage(dm.id, m.id, 'intruder@acme.com')).rejects.toThrow();
  });

  it('pinMessage throws NotFound for an unknown message and refuses a deleted one', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    await expect(service.pinMessage(chan.id, 'ghost', 'me@acme.com')).rejects.toThrow();
    const m = await service.sendMessage(chan.id, 'me@acme.com', 'bye');
    await service.deleteMessage(m.id, 'me@acme.com');
    await expect(service.pinMessage(chan.id, m.id, 'me@acme.com')).rejects.toThrow(/deleted/);
  });

  it('pinMessage publishes conversation.updated', async () => {
    const { service } = createChat();
    const events: ChatEventEnvelope[] = [];
    const chan = await service.createChannel('general', 'me@acme.com');
    const m = await service.sendMessage(chan.id, 'me@acme.com', 'x');
    service.subscribe((e) => events.push(e));
    await service.pinMessage(chan.id, m.id, 'me@acme.com');
    expect(events.some((e) => e.type === 'conversation.updated')).toBe(true);
  });
});

describe('chat / forwarding (§4.2)', () => {
  it('normalizeMessage leaves forwardedFrom undefined for a legacy row', () => {
    const legacy: ChatMessage = {
      id: 'm1',
      conversationId: 'c1',
      senderEmail: 'me@acme.com',
      body: 'hi',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(normalizeMessage(legacy).forwardedFrom).toBeUndefined();
  });

  it('forwards a message into another conversation with a snapshot + optional note', async () => {
    const { service } = createChat();
    const src = await service.createChannel('general', 'author@acme.com');
    const dst = await service.createChannel('random', 'author@acme.com');
    const original = await service.sendMessage(src.id, 'author@acme.com', 'original body');

    const forwarded = await service.forwardMessage(original.id, dst.id, 'me@acme.com', 'fyi');
    expect(forwarded.conversationId).toBe(dst.id);
    expect(forwarded.senderEmail).toBe('me@acme.com');
    expect(forwarded.body).toBe('fyi');
    expect(forwarded.forwardedFrom).toEqual({
      messageId: original.id,
      conversationId: src.id,
      senderEmail: 'author@acme.com',
    });
  });

  it('allows an empty note (the card is the payload)', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    const original = await service.sendMessage(chan.id, 'me@acme.com', 'body');
    const forwarded = await service.forwardMessage(original.id, chan.id, 'me@acme.com');
    expect(forwarded.body).toBe('');
    expect(forwarded.forwardedFrom?.messageId).toBe(original.id);
  });

  it('rejects when the forwarder cannot see the SOURCE (private DM)', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    const dst = await service.createChannel('general', 'a@acme.com');
    const secret = await service.sendMessage(dm.id, 'a@acme.com', 'secret');
    await expect(
      service.forwardMessage(secret.id, dst.id, 'intruder@acme.com', 'peek'),
    ).rejects.toThrow();
  });

  it('rejects when the forwarder cannot see the DESTINATION (private channel)', async () => {
    const { service } = createChat();
    const src = await service.createChannel('general', 'me@acme.com');
    const original = await service.sendMessage(src.id, 'me@acme.com', 'hi');
    const secret = await service.createChannel('secret', 'owner@acme.com', {
      visibility: 'private',
    });
    await expect(service.forwardMessage(original.id, secret.id, 'me@acme.com')).rejects.toThrow();
  });

  it('refuses forwarding a deleted message', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    const m = await service.sendMessage(chan.id, 'me@acme.com', 'bye');
    await service.deleteMessage(m.id, 'me@acme.com');
    await expect(service.forwardMessage(m.id, chan.id, 'me@acme.com')).rejects.toThrow(/deleted/);
  });

  it('publishes message.created to the destination', async () => {
    const { service } = createChat();
    const src = await service.createChannel('general', 'me@acme.com');
    const dst = await service.createChannel('random', 'me@acme.com');
    const original = await service.sendMessage(src.id, 'me@acme.com', 'x');
    const events: ChatEventEnvelope[] = [];
    service.subscribe((e) => events.push(e));
    await service.forwardMessage(original.id, dst.id, 'me@acme.com', 'note');
    const created = events.find((e) => e.type === 'message.created');
    expect(created?.conversationId).toBe(dst.id);
  });
});

describe('chat / bookmarks (conversation-shared, §4.3)', () => {
  it('sanitizeBookmarkUrl trims, https-prefixes a bare host, and rejects empty', () => {
    expect(sanitizeBookmarkUrl('  https://a.com ')).toBe('https://a.com');
    expect(sanitizeBookmarkUrl('acme.com/docs')).toBe('https://acme.com/docs');
    expect(sanitizeBookmarkUrl('http://a.com')).toBe('http://a.com');
    expect(sanitizeBookmarkUrl('   ')).toBeNull();
    // A scheme already present is left as-is (the UI scheme guard rejects dangerous ones separately).
    expect(sanitizeBookmarkUrl('mailto:a@b.com')).toBe('mailto:a@b.com');
  });

  it('normalizeConversation defaults bookmarks to [] (legacy row loads unchanged)', () => {
    const legacy: Conversation = {
      id: 'c1',
      kind: 'channel',
      name: 'general',
      memberEmails: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(normalizeConversation(legacy).bookmarks).toEqual([]);
  });

  it('adds a bookmark chip (label + normalized url) and lists it', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    const updated = await service.addBookmark(chan.id, '  Docs  ', 'acme.com/docs', 'me@acme.com');
    expect(updated.bookmarks).toHaveLength(1);
    expect(updated.bookmarks?.[0]).toMatchObject({ label: 'Docs', url: 'https://acme.com/docs' });
    const listed = await service.listBookmarks(chan.id);
    expect(listed.map((b) => b.label)).toEqual(['Docs']);
  });

  it('rejects an empty label or an empty url', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    await expect(
      service.addBookmark(chan.id, '  ', 'https://a.com', 'me@acme.com'),
    ).rejects.toThrow(/label/);
    await expect(service.addBookmark(chan.id, 'Docs', '   ', 'me@acme.com')).rejects.toThrow(/url/);
  });

  it('removes a bookmark by id and is idempotent for an unknown id', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    const added = await service.addBookmark(chan.id, 'Docs', 'https://a.com', 'me@acme.com');
    const id = added.bookmarks![0]!.id;
    const removed = await service.removeBookmark(chan.id, id, 'me@acme.com');
    expect(removed.bookmarks).toEqual([]);
    // Removing again is a no-op.
    expect((await service.removeBookmark(chan.id, id, 'me@acme.com')).bookmarks).toEqual([]);
  });

  it('a non-member cannot add a bookmark to a private DM (canSee gate)', async () => {
    const { service } = createChat();
    const dm = await service.ensureDm('a@acme.com', 'b@acme.com');
    await expect(
      service.addBookmark(dm.id, 'Docs', 'https://a.com', 'intruder@acme.com'),
    ).rejects.toThrow();
  });

  it('addBookmark publishes conversation.updated', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('general', 'me@acme.com');
    const events: ChatEventEnvelope[] = [];
    service.subscribe((e) => events.push(e));
    await service.addBookmark(chan.id, 'Docs', 'https://a.com', 'me@acme.com');
    expect(events.some((e) => e.type === 'conversation.updated')).toBe(true);
  });

  it('bookmarks + pins survive a FileChatRepo restart (persisted on the conversation record)', async () => {
    const dir = tmpDir();
    const { service } = createChat({ repo: new FileChatRepo(dir) });
    const chan = await service.createChannel('general', 'me@acme.com');
    const m = await service.sendMessage(chan.id, 'me@acme.com', 'pin me');
    await service.pinMessage(chan.id, m.id, 'me@acme.com');
    await service.addBookmark(chan.id, 'Docs', 'https://a.com', 'me@acme.com');

    const reopened = createChat({ repo: new FileChatRepo(dir) }).service;
    const conv = await reopened.getConversation(chan.id);
    expect(conv?.pinnedMessageIds).toEqual([m.id]);
    expect(conv?.bookmarks?.[0]).toMatchObject({ label: 'Docs', url: 'https://a.com' });
  });
});

describe('persisted ids survive a restart (RandomIds — the section-1 collision regression)', () => {
  it('sections created across "restarts" (fresh service, SAME repo) get distinct ids', async () => {
    // Live bug: the platform composed the chat service with the default SequentialIds, whose counter
    // resets on every redeploy — so "Design Team" (pre-restart) and "Accounts" (post-restart) BOTH
    // minted `section-1`, and the sidebar rendered identical contents under every custom section.
    // The production composition now passes RandomIds; this drives that exact restart sequence.
    const repo = new InMemoryChatRepo();
    const before = createChat({ repo, ids: new RandomIds() });
    await before.service.createSidebarSection('u@x.com', 'Design Team');

    // Simulate the redeploy: a brand-new service instance over the SAME persisted repo.
    const after = createChat({ repo, ids: new RandomIds() });
    await after.service.createSidebarSection('u@x.com', 'Accounts');

    const sections = await after.service.listSidebarSections('u@x.com');
    expect(sections).toHaveLength(2);
    expect(new Set(sections.map((s) => s.id)).size).toBe(2);
  });

  it('channels created across "restarts" get distinct ids too (same hazard)', async () => {
    const repo = new InMemoryChatRepo();
    const before = createChat({ repo, ids: new RandomIds() });
    const a = await before.service.createChannel('alpha', 'u@x.com');
    const after = createChat({ repo, ids: new RandomIds() });
    const b = await after.service.createChannel('beta', 'u@x.com');
    expect(a.id).not.toBe(b.id);
  });
});

describe('deleteChannel (admin-only hard delete) + setHidden (per-user delete-for-me)', () => {
  it('lets the creator hard-delete a channel — messages + user-state gone, event published', async () => {
    const repo = new InMemoryChatRepo();
    const events: ChatEventEnvelope[] = [];
    const realtime = new InProcessChatRealtime();
    realtime.subscribe((e) => events.push(e));
    const { service } = createChat({ repo, realtime });

    const chan = await service.createChannel('doomed', 'admin@x.com', { visibility: 'private' });
    await service.addMembers(chan.id, ['member@x.com'], 'admin@x.com');
    await service.sendMessage(chan.id, 'admin@x.com', 'hi');
    await service.setStarred(chan.id, 'member@x.com', true);

    await service.deleteChannel(chan.id, 'admin@x.com');

    expect(await service.getConversation(chan.id)).toBeNull();
    expect(await repo.listMessages(chan.id)).toEqual([]);
    expect(await repo.getUserState('member@x.com', chan.id)).toBeNull();
    // A conversation.deleted event fired, snapshotting the (private) members for delivery.
    const deleted = events.find((e) => e.type === 'conversation.deleted');
    expect(deleted).toBeDefined();
    const payload = deleted!.payload as {
      conversationId: string;
      wasPublic: boolean;
      memberEmails: string[];
    };
    expect(payload.conversationId).toBe(chan.id);
    expect(payload.wasPublic).toBe(false);
    expect(payload.memberEmails).toEqual(expect.arrayContaining(['admin@x.com', 'member@x.com']));
  });

  it('refuses deletion by a non-creator, and refuses deleting a legacy channel with no admin', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('team', 'admin@x.com');
    await service.addMembers(chan.id, ['member@x.com'], 'admin@x.com');
    // A member who is not the creator cannot delete it.
    await expect(service.deleteChannel(chan.id, 'member@x.com')).rejects.toThrow(/admin/i);
    // Still there.
    expect(await service.getConversation(chan.id)).not.toBeNull();

    // A DM is never admin-deletable.
    const dm = await service.ensureDm('a@x.com', 'b@x.com');
    await expect(service.deleteChannel(dm.id, 'a@x.com')).rejects.toThrow(/only channels/i);
  });

  it('setHidden toggles a per-user hidden flag (delete-for-me), gated by canSee', async () => {
    const { service } = createChat();
    const chan = await service.createChannel('shared', 'me@x.com'); // public
    await service.setHidden(chan.id, 'me@x.com', true);
    expect((await service.getUserState(chan.id, 'me@x.com'))?.hidden).toBe(true);
    await service.setHidden(chan.id, 'me@x.com', false);
    expect((await service.getUserState(chan.id, 'me@x.com'))?.hidden).toBe(false);

    // Cannot hide a PRIVATE conversation you can't see.
    const priv = await service.createChannel('secret', 'owner@x.com', { visibility: 'private' });
    await expect(service.setHidden(priv.id, 'outsider@x.com', true)).rejects.toThrow(/view/i);
  });

  it('FileChatRepo.deleteConversation removes the row, its messages, and user-state on disk', async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'chat-del-'));
    try {
      const repo = new FileChatRepo(dir);
      const svc1 = createChat({ repo, ids: new RandomIds() }).service;
      const chan = await svc1.createChannel('gone', 'admin@x.com', { visibility: 'private' });
      await svc1.sendMessage(chan.id, 'admin@x.com', 'bye');
      await svc1.setStarred(chan.id, 'admin@x.com', true);
      await svc1.deleteChannel(chan.id, 'admin@x.com');

      // A FRESH repo over the same dir must NOT see the conversation, its messages, or the user-state.
      const repo2 = new FileChatRepo(dir);
      expect(await repo2.getConversation(chan.id)).toBeNull();
      expect(await repo2.listMessages(chan.id)).toEqual([]);
      expect(await repo2.getUserState('admin@x.com', chan.id)).toBeNull();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
