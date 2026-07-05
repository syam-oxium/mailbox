import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import { createMailbox, SequentialIds } from '../../src/index';
import { resolveThreadId, type StoredMessage } from '../../src/domain/message';

function setup(owner = 'me@acme.com') {
  const clock = new FakeClock(new Date('2026-06-01T00:00:00.000Z'));
  const env = createMailbox({ clock, ids: new SequentialIds(), owner });
  return { ...env, clock, owner };
}

/**
 * Regression coverage for the "wrong thread" bugs: inbound mail that merely shared a normalized
 * subject with an unrelated conversation was collapsing into it, because threading fell back to
 * subject-only matching (References/In-Reply-To were dropped end-to-end, and the fallback ignored
 * who the correspondents were).
 */
describe('mailbox / threading is participant-scoped (SYS-MBX-004)', () => {
  it('does NOT merge two unrelated senders that share a subject', async () => {
    const { service } = setup('me@acme.com');
    const fromGoutham = await service.receive({
      from: 'goutham@x.com',
      to: ['me@acme.com'],
      subject: 'Meeting',
      body: 'from goutham',
      messageIdHeader: 'g1@x',
    });
    const fromSooraj = await service.receive({
      from: 'sooraj@x.com',
      to: ['me@acme.com'],
      subject: 'Meeting',
      body: 'from sooraj',
      messageIdHeader: 's1@x',
    });

    expect(fromSooraj.threadId).not.toBe(fromGoutham.threadId);
    const inbox = await service.listFolder('Inbox');
    expect(inbox).toHaveLength(2);
  });

  it('threads a genuine reply via References even when subjects differ', async () => {
    const { service } = setup('me@acme.com');
    const original = await service.receive({
      from: 'goutham@x.com',
      to: ['me@acme.com'],
      subject: 'Meeting',
      body: 'hi',
      messageIdHeader: 'g1@x',
    });
    const reply = await service.receive({
      from: 'goutham@x.com',
      to: ['me@acme.com'],
      subject: 'totally different subject line',
      body: 'reply',
      messageIdHeader: 'g2@x',
      references: ['g1@x'],
    });
    expect(reply.threadId).toBe(original.threadId);
  });

  it('still threads a same-correspondent reply by subject when References are absent', async () => {
    const { service } = setup('me@acme.com');
    const original = await service.receive({
      from: 'goutham@x.com',
      to: ['me@acme.com'],
      subject: 'Meeting',
      body: 'hi',
      messageIdHeader: 'g1@x',
    });
    const reply = await service.receive({
      from: 'goutham@x.com',
      to: ['me@acme.com'],
      subject: 'Re: Meeting',
      body: 'reply',
      messageIdHeader: 'g2@x',
    });
    expect(reply.threadId).toBe(original.threadId);
  });

  it('reply stamps Message-ID + In-Reply-To + References on the outbound wire', async () => {
    const { service, outbound } = setup('me@acme.com');
    const incoming = await service.receive({
      from: 'goutham@x.com',
      to: ['me@acme.com'],
      subject: 'Meeting',
      body: 'hi',
      messageIdHeader: 'g1@x',
    });
    await service.reply(incoming.id, {
      to: ['goutham@x.com'],
      subject: 'Re: Meeting',
      body: 'sure',
    });
    const wire = outbound.sent.at(-1)!;
    expect(wire.inReplyTo).toBe('g1@x');
    expect(wire.references).toContain('g1@x');
    expect(wire.messageId).toBeTruthy();
  });

  it('round-trips a reply back into the sender thread via Message-ID (cross-mailbox)', async () => {
    // syam composes to goutham; the wire Message-ID becomes goutham's stored id.
    const syam = setup('syam@acme.com');
    const composed = await syam.service.sendComposed({
      to: ['goutham@acme.com'],
      subject: 'Meeting',
      body: 'agenda',
    });
    const wireId = syam.outbound.sent.at(-1)!.messageId!;

    // goutham receives it (inbound carries that Message-ID), then replies.
    const goutham = setup('goutham@acme.com');
    const received = await goutham.service.receive({
      from: 'syam@acme.com',
      to: ['goutham@acme.com'],
      subject: 'Meeting',
      body: 'agenda',
      messageIdHeader: wireId,
    });
    await goutham.service.reply(received.id, {
      to: ['syam@acme.com'],
      subject: 'Re: Meeting',
      body: 'works for me',
    });
    const replyWire = goutham.outbound.sent.at(-1)!;

    // syam receives goutham's reply — References point back at the composed message → same thread.
    const back = await syam.service.receive({
      from: 'goutham@acme.com',
      to: ['syam@acme.com'],
      subject: 'Re: Meeting',
      body: 'works for me',
      messageIdHeader: replyWire.messageId!,
      references: replyWire.references,
    });
    expect(back.threadId).toBe(composed.threadId);
  });

  it('resolveThreadId requires correspondent overlap for the subject fallback', () => {
    const existing: StoredMessage[] = [
      {
        id: 'x',
        threadId: 't-goutham',
        folder: 'Sent',
        from: 'me@acme.com',
        to: ['goutham@x.com'],
        subject: 'Meeting',
        snippet: '',
        body: '',
        receivedAt: '2026-06-01T00:00:00.000Z',
        read: true,
        starred: false,
        labelIds: [],
        messageIdHeader: 'g0@local',
        references: [],
      },
    ];
    // Same subject, DIFFERENT correspondent → new thread, not the goutham one.
    expect(
      resolveThreadId(
        {
          messageIdHeader: 's1@x',
          references: [],
          subject: 'Re: Meeting',
          from: 'sooraj@x.com',
          to: ['me@acme.com'],
        },
        existing,
        'me@acme.com',
      ),
    ).toBe('s1@x');
    // Same subject, SAME correspondent → threads into the goutham conversation.
    expect(
      resolveThreadId(
        {
          messageIdHeader: 'g1@x',
          references: [],
          subject: 'Re: Meeting',
          from: 'goutham@x.com',
          to: ['me@acme.com'],
        },
        existing,
        'me@acme.com',
      ),
    ).toBe('t-goutham');
  });
});
