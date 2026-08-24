import { describe, it, expect } from 'vitest';
import { mkdtempSync, statSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeClock } from '@email-platform/testkit';
import { FileMailboxRepo, createMailbox, SequentialIds } from '../../src/index';
import type { StoredMessage } from '../../src/domain/message';

/**
 * The durable adapter rewrites its ENTIRE document (message bodies included) on every write, so the
 * number of writes — not the number of messages — is what makes opening a thread slow. These tests
 * pin the batching so the per-message pattern cannot come back.
 */

function message(i: number, over: Partial<StoredMessage> = {}): StoredMessage {
  return {
    id: `msg-${i}`,
    threadId: 'thread-1',
    folder: 'Inbox',
    from: `s${i}@p.com`,
    to: ['me@acme.com'],
    subject: `S ${i}`,
    snippet: 'x',
    body: '<p>body</p>',
    receivedAt: '2026-06-01T00:00:00.000Z',
    read: false,
    starred: false,
    labelIds: [],
    messageIdHeader: `m${i}@p.com`,
    references: [],
    ...over,
  };
}

/** A repo that records how many durable writes happened. */
function countingRepo() {
  const file = join(mkdtempSync(join(tmpdir(), 'mbx-batch-')), 'me@acme.com.json');
  const repo = new FileMailboxRepo(file);
  let writes = 0;
  const wrapped = new Proxy(repo, {
    get(target, prop, recv) {
      const value = Reflect.get(target, prop, recv);
      if (prop === 'saveMessage' || prop === 'saveMessages') {
        return async (...args: unknown[]) => {
          writes += 1;
          return (value as (...a: unknown[]) => Promise<void>).apply(target, args);
        };
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { repo: wrapped, file, writes: () => writes };
}

describe('bulk mailbox writes are batched', () => {
  it('saveMessages upserts the whole batch in a single write', async () => {
    const { repo, writes } = countingRepo();
    await repo.saveMessages([message(1), message(2), message(3), message(4)]);
    expect(writes()).toBe(1);
    expect(await repo.messages()).toHaveLength(4);
  });

  it('saveMessages updates existing messages in place rather than duplicating them', async () => {
    const { repo } = countingRepo();
    await repo.saveMessages([message(1), message(2)]);
    await repo.saveMessages([message(1, { read: true }), message(3)]);
    const all = await repo.messages();
    expect(all).toHaveLength(3); // msg-1 updated, msg-3 appended
    expect(all.find((m) => m.id === 'msg-1')?.read).toBe(true);
    expect(all.map((m) => m.id)).toEqual(['msg-1', 'msg-2', 'msg-3']); // order preserved
  });

  it('persists the batch durably (a fresh reader sees it)', async () => {
    const { repo, file } = countingRepo();
    await repo.saveMessages([message(1), message(2)]);
    expect(statSync(file).size).toBeGreaterThan(0);
    const reopened = new FileMailboxRepo(file);
    expect(await reopened.messages()).toHaveLength(2);
  });

  it('an empty batch touches the file system not at all', async () => {
    const { repo, file } = countingRepo();
    await repo.saveMessages([]);
    // Measured on the file itself, not on call counts: an empty batch must not even create it.
    expect(existsSync(file)).toBe(false);
    expect(await repo.messages()).toHaveLength(0);
  });

  it('re-marking an already-read thread writes nothing (idempotent open)', async () => {
    const { repo, file } = countingRepo();
    const { service } = createMailbox({
      clock: new FakeClock(new Date('2026-06-01T00:00:00.000Z')),
      ids: new SequentialIds(),
      owner: 'me@acme.com',
      repo,
    });
    await repo.saveMessages([message(1), message(2)]);

    await service.markManyRead(['msg-1', 'msg-2'], true);
    const afterFirst = statSync(file).mtimeMs;
    await new Promise((r) => setTimeout(r, 12));
    await service.markManyRead(['msg-1', 'msg-2'], true); // already read — nothing to persist
    expect(statSync(file).mtimeMs).toBe(afterFirst);
  });
});

describe('bodies are persisted in a sidecar so flag edits stay cheap', () => {
  const bodiesOf = (file: string) => file.replace(/\.json$/, '') + '.bodies.json';

  it('splits bodies out of the metadata file, and metadata stays small', async () => {
    const { repo, file } = countingRepo();
    const big = 'x'.repeat(50_000);
    await repo.saveMessages([message(1, { body: big }), message(2, { body: big })]);

    const metadata = JSON.parse(readFileSync(file, 'utf8')) as { messages: unknown[] };
    expect(readFileSync(file, 'utf8')).not.toContain(big); // bodies are NOT in the hot document
    expect(metadata.messages).toHaveLength(2);
    expect(readFileSync(bodiesOf(file), 'utf8')).toContain(big);
  });

  it('a flag-only edit does not rewrite the bodies sidecar', async () => {
    const { repo, file } = countingRepo();
    await repo.saveMessages([message(1, { body: 'hello' }), message(2, { body: 'world' })]);
    const sidecarMtime = statSync(bodiesOf(file)).mtimeMs;
    await new Promise((r) => setTimeout(r, 12));

    await repo.saveMessage({ ...message(1, { body: 'hello' }), read: true }); // flag only
    expect(statSync(bodiesOf(file)).mtimeMs).toBe(sidecarMtime); // untouched — the whole point
  });

  it('a changed body DOES rewrite the sidecar', async () => {
    const { repo, file } = countingRepo();
    await repo.saveMessage(message(1, { body: 'before' }));
    const mtime = statSync(bodiesOf(file)).mtimeMs;
    await new Promise((r) => setTimeout(r, 12));

    await repo.saveMessage(message(1, { body: 'after' }));
    expect(statSync(bodiesOf(file)).mtimeMs).not.toBe(mtime);
    expect((await new FileMailboxRepo(file).getMessage('msg-1'))?.body).toBe('after');
  });

  it('reads a LEGACY inline-body file and splits it on the next write, losing nothing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mbx-legacy-'));
    const file = join(dir, 'legacy.json');
    // Exactly the old on-disk shape: bodies inline, no sidecar.
    writeFileSync(
      file,
      JSON.stringify({
        messages: [message(1, { body: 'legacy one' }), message(2, { body: 'legacy two' })],
        drafts: [],
        labels: [],
        rules: [],
        outbox: [],
        settings: {},
      }),
    );
    const repo = new FileMailboxRepo(file);
    // Reads correctly BEFORE any migration step.
    expect((await repo.getMessage('msg-1'))?.body).toBe('legacy one');

    await repo.saveMessage({ ...message(1, { body: 'legacy one' }), read: true });
    expect(existsSync(bodiesOf(file))).toBe(true); // split happened on first write

    const reopened = new FileMailboxRepo(file);
    expect((await reopened.getMessage('msg-1'))?.body).toBe('legacy one');
    expect((await reopened.getMessage('msg-2'))?.body).toBe('legacy two');
  });
});
