import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import { createMailbox, SequentialIds } from '../../src/index';
import { normalizeSubject, resolveThreadId } from '../../src/domain/message';
import { parseQuery } from '../../src/domain/search';
import { renderTemplate } from '../../src/domain/compose';

function setup() {
  const clock = new FakeClock(new Date('2026-06-01T00:00:00.000Z'));
  const env = createMailbox({ clock, ids: new SequentialIds(), owner: 'me@acme.com' });
  return { ...env, clock };
}

describe('mailbox / threading (SYS-MBX-004)', () => {
  it('normalizes subjects and groups replies into one thread', async () => {
    expect(normalizeSubject('Re: Fwd: Hello')).toBe('hello');
    const { service } = setup();
    const a = await service.receive({
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Project',
      body: 'hi',
      messageIdHeader: 'm1@x',
    });
    const b = await service.receive({
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Re: Project',
      body: 'reply',
      messageIdHeader: 'm2@x',
      references: ['m1@x'],
    });
    expect(b.threadId).toBe(a.threadId);
    const threads = await service.listFolder('Inbox');
    expect(threads).toHaveLength(1);
    expect(threads[0]!.messages).toHaveLength(2);
  });

  it('resolveThreadId falls back to subject grouping for the same correspondent', () => {
    const existing = [
      {
        id: 'x',
        threadId: 't1',
        subject: 'Lunch',
        from: 'a@x.com',
        to: ['me@acme.com'],
        messageIdHeader: 'a@x',
        references: [],
      } as never,
    ];
    expect(
      resolveThreadId(
        {
          messageIdHeader: 'b@x',
          references: [],
          subject: 'RE: Lunch',
          from: 'me@acme.com',
          to: ['a@x.com'],
        },
        existing,
        'me@acme.com',
      ),
    ).toBe('t1');
  });
});

describe('mailbox / organize (SYS-MBX-004)', () => {
  it('stars, reads, archives, and lists Starred across folders', async () => {
    const { service } = setup();
    const m = await service.receive({
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Hi',
      body: 'x',
      messageIdHeader: 'm1@x',
    });
    await service.star(m.id);
    await service.markRead(m.id);
    await service.archive(m.id);
    const archived = await service.listFolder('Archive');
    expect(archived).toHaveLength(1);
    const starred = await service.listFolder('Starred');
    expect(starred).toHaveLength(1); // starred survives archiving
  });
});

describe('mailbox / rules (SYS-MBX-006)', () => {
  it('applies a rule that labels and skips the inbox', async () => {
    const { service } = setup();
    const label = await service.createLabel('Newsletters', '#ff0');
    await service.createRule({
      enabled: true,
      conditions: [{ field: 'from', op: 'contains', value: 'news@' }],
      actions: { addLabelIds: [label.id], skipInbox: true, markRead: true },
    });
    const m = await service.receive({
      from: 'news@daily.com',
      to: ['me@acme.com'],
      subject: 'Daily',
      body: 'x',
      messageIdHeader: 'n1@d',
    });
    expect(m.folder).toBe('Archive');
    expect(m.labelIds).toContain(label.id);
    expect(m.read).toBe(true);
  });
});

describe('mailbox / compose: scheduled + undo send (SYS-MBX-002)', () => {
  it('holds for the undo window, can be canceled, and releases when due', async () => {
    const { service, outbound, clock } = setup();
    const draft = await service.saveDraft({ to: ['bob@beta.com'], subject: 'Hello', body: 'hi' });
    const entry = await service.send(draft.id, { undoWindowSeconds: 15 });

    expect(await service.processOutbox()).toHaveLength(0); // still in undo window
    expect(outbound.sent).toHaveLength(0);

    clock.advance(16_000);
    const released = await service.processOutbox();
    expect(released).toHaveLength(1);
    expect(outbound.sent[0]).toMatchObject({ to: ['bob@beta.com'], subject: 'Hello' });
    const sent = await service.listFolder('Sent');
    expect(sent).toHaveLength(1);
    void entry;
  });

  it('delivers cc/bcc on a released scheduled send, keeping them off the stored To line', async () => {
    const { service, outbound, clock } = setup();
    const draft = await service.saveDraft({
      to: ['alex@x.com'],
      cc: ['jane@x.com'],
      bcc: ['secret@x.com'],
      subject: 'Later',
      body: 'see you then',
    });
    await service.send(draft.id, { undoWindowSeconds: 15 });

    clock.advance(16_000);
    await service.processOutbox();

    // Same envelope contract as sendComposed: To/Cc/Bcc are separate fields, never merged into To.
    const transmitted = outbound.sent[0]!;
    expect(transmitted.to).toEqual(['alex@x.com']);
    expect(transmitted.cc).toEqual(['jane@x.com']);
    expect(transmitted.bcc).toEqual(['secret@x.com']);

    // The stored Sent copy keeps cc/bcc off the visible To line (matches sendComposed).
    const sent = await service.listFolder('Sent');
    expect(sent[0]!.messages[0]!.to).toEqual(['alex@x.com']);
  });

  it('omits cc/bcc envelope fields when the draft has none', async () => {
    const { service, outbound, clock } = setup();
    const draft = await service.saveDraft({ to: ['bob@beta.com'], subject: 'Plain', body: 'hi' });
    await service.send(draft.id, { undoWindowSeconds: 15 });
    clock.advance(16_000);
    await service.processOutbox();
    expect(outbound.sent[0]!.cc).toBeUndefined();
    expect(outbound.sent[0]!.bcc).toBeUndefined();
  });

  it('undo cancels a held message', async () => {
    const { service, outbound, clock } = setup();
    const draft = await service.saveDraft({ to: ['bob@beta.com'], subject: 'Oops', body: 'no' });
    const entry = await service.send(draft.id, { undoWindowSeconds: 15 });
    expect(await service.undoSend(entry.id)).toBe(true);
    clock.advance(60_000);
    await service.processOutbox();
    expect(outbound.sent).toHaveLength(0);
  });

  it('renders templates with placeholders', () => {
    expect(renderTemplate('Hi {{name}}, re {{topic}}', { name: 'Bo', topic: 'Q3' })).toBe(
      'Hi Bo, re Q3',
    );
  });
});

describe('mailbox / search (SYS-MBX-005)', () => {
  it('parses operators and filters messages', async () => {
    const { service } = setup();
    await service.receive({
      from: 'alice@x.com',
      to: ['me@acme.com'],
      subject: 'Invoice 42',
      body: 'pay please',
      messageIdHeader: 's1@x',
    });
    await service.receive({
      from: 'bob@y.com',
      to: ['me@acme.com'],
      subject: 'Lunch',
      body: 'tomorrow',
      messageIdHeader: 's2@y',
    });

    expect(parseQuery('from:alice invoice').from).toBe('alice');
    const r1 = await service.search('from:alice invoice');
    expect(r1).toHaveLength(1);
    const r2 = await service.search('is:unread');
    expect(r2.length).toBeGreaterThanOrEqual(2);
  });
});

describe('mailbox / reply (SYS-MBX-002)', () => {
  it('files a reply into the same thread, transmits it, and supports undo (delete)', async () => {
    const { service, outbound, repo } = setup();
    const original = await service.receive({
      from: 'substack@x.com',
      to: ['me@acme.com'],
      subject: 'What the markets are saying',
      body: 'Hello',
      messageIdHeader: 'orig@x',
    });

    const sent = await service.reply(original.id, {
      to: ['substack@x.com'],
      subject: 'Re: What the markets are saying',
      body: '<p>Thank you for sharing this update.</p>',
    });

    // Sent copy is threaded with the original and lands in Sent.
    expect(sent.threadId).toBe(original.threadId);
    expect(sent.folder).toBe('Sent');
    expect(sent.from).toBe('me@acme.com');
    expect(sent.references).toContain('orig@x');
    expect(sent.snippet).toBe('Thank you for sharing this update.');

    // It transmits via the outbound port and shows in the conversation.
    expect(outbound.sent.some((s) => s.to.includes('substack@x.com'))).toBe(true);
    const thread = await service.getThread(original.threadId);
    expect(thread.messages.map((m) => m.id)).toContain(sent.id);

    // Undo permanently removes the sent copy from the conversation.
    await service.deleteMessage(sent.id);
    expect(await repo.getMessage(sent.id)).toBeNull();
    const after = await service.getThread(original.threadId);
    expect(after.messages.map((m) => m.id)).not.toContain(sent.id);
  });

  it('delivers cc and bcc recipients but keeps them off the visible To line', async () => {
    const { service, outbound } = setup();
    const original = await service.receive({
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Hi',
      body: 'x',
      messageIdHeader: 'm@x',
    });
    const sent = await service.reply(original.id, {
      to: ['a@x.com'],
      cc: ['c@x.com'],
      bcc: ['b@x.com'],
      subject: 'Re: Hi',
      body: 'ok',
    });
    expect(sent.to).toEqual(['a@x.com']);
    const transmitted = outbound.sent.at(-1)!;
    // To/Cc/Bcc are delivered as SEPARATE envelope fields — the adapter renders To + Cc headers and
    // keeps Bcc out of the headers, so Bcc never leaks onto the visible recipient lines.
    expect(transmitted.to).toEqual(['a@x.com']);
    expect(transmitted.cc).toEqual(['c@x.com']);
    expect(transmitted.bcc).toEqual(['b@x.com']);
  });
});

describe('mailbox / compose send (SYS-MBX-002)', () => {
  it('sends a new message, files it in Sent, delivers cc/bcc, and supports undo', async () => {
    const { service, outbound, repo } = setup();
    const sent = await service.sendComposed({
      to: ['alex@x.com'],
      cc: ['jane@x.com'],
      bcc: ['secret@x.com'],
      subject: 'Exciting New Design Project',
      body: '<p>Hi Alex and Jane</p>',
    });
    expect(sent.folder).toBe('Sent');
    expect(sent.from).toBe('me@acme.com');
    expect(sent.to).toEqual(['alex@x.com']); // cc/bcc kept off the To line
    expect(sent.snippet).toBe('Hi Alex and Jane');
    const transmitted = outbound.sent.at(-1)!;
    // Delivered as separate envelope fields (To/Cc visible, Bcc private) — not merged into To.
    expect(transmitted.to).toEqual(['alex@x.com']);
    expect(transmitted.cc).toEqual(['jane@x.com']);
    expect(transmitted.bcc).toEqual(['secret@x.com']);

    // Appears in Sent, and undo removes it.
    expect((await service.listFolder('Sent')).some((t) => t.threadId === sent.threadId)).toBe(true);
    await service.deleteMessage(sent.id);
    expect(await repo.getMessage(sent.id)).toBeNull();
  });

  it('rejects a send with no recipient', async () => {
    const { service } = setup();
    await expect(service.sendComposed({ to: [], subject: 'x', body: 'y' })).rejects.toThrow(
      /recipient/i,
    );
  });

  it('accepts Cc-only and Bcc-only sends (undisclosed recipients are valid mail)', async () => {
    const { service, outbound } = setup();
    await service.sendComposed({ to: [], cc: ['cc@x.com'], subject: 'cc only', body: 'y' });
    await service.sendComposed({ to: [], bcc: ['bcc@x.com'], subject: 'bcc only', body: 'y' });
    expect(outbound.sent).toHaveLength(2);
    expect(outbound.sent[0]?.cc).toEqual(['cc@x.com']);
    expect(outbound.sent[1]?.bcc).toEqual(['bcc@x.com']);
  });

  it('starts its own thread and never subject-matches into an existing conversation', async () => {
    const { service } = setup();
    await service.receive({
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Lunch',
      body: 'x',
      messageIdHeader: 'orig@x',
    });
    const sent = await service.sendComposed({ to: ['b@y.com'], subject: 'Lunch', body: 'new' });
    const inbound = (await service.listFolder('Inbox'))[0]!;
    expect(sent.threadId).not.toBe(inbound.threadId);
  });

  it('refuses to recall anything but the owner’s own recent Sent copy (IDOR guard)', async () => {
    const { service } = setup();
    const inbound = await service.receive({
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Hi',
      body: 'x',
      messageIdHeader: 'm@x',
    });
    await expect(service.deleteMessage(inbound.id)).rejects.toThrow(/recallable/i);
    await expect(service.deleteMessage('does-not-exist')).resolves.toBeUndefined();
  });
});

describe('mailbox / personalization (SYS-MBX-007)', () => {
  it('auto-replies when the vacation responder is active', async () => {
    const { service, outbound, repo } = setup();
    await repo.saveSettings({
      ...(await repo.getSettings()),
      vacation: { enabled: true, subject: 'OOO', message: 'Away until July' },
    });
    await service.receive({
      from: 'a@x.com',
      to: ['me@acme.com'],
      subject: 'Hi',
      body: 'x',
      messageIdHeader: 'v1@x',
    });
    expect(outbound.sent.some((s) => s.subject === 'OOO')).toBe(true);
  });
});
