import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeClock } from '@email-platform/testkit';
import { MailboxService } from '../../src/application/mailbox-service';
import {
  FileMailboxRepo,
  InMemoryAttachmentBlobStore,
  CapturingOutbound,
  RandomIds,
  SequentialIds,
} from '../../src/index';

const files: string[] = [];
function tmpFile(): string {
  const p = join(tmpdir(), `mbx-id-${Math.random().toString(36).slice(2)}.json`);
  files.push(p);
  return p;
}
afterEach(async () => {
  await Promise.all(files.splice(0).map((f) => fs.rm(f, { force: true }).catch(() => {})));
});

/**
 * A durable mailbox backed by a real file, rebuilt on each call to model a PROCESS RESTART: the repo
 * reloads from disk but the id generator is brand new. This is the exact condition that corrupted
 * production data — a fresh counter re-issues ids that already exist on disk.
 */
function bootMailbox(filePath: string, ids: { next(prefix?: string): string }) {
  const repo = new FileMailboxRepo(filePath);
  return new MailboxService({
    repo,
    blobs: new InMemoryAttachmentBlobStore(),
    outbound: new CapturingOutbound(),
    clock: new FakeClock(new Date('2026-07-05T00:00:00.000Z')),
    ids,
    owner: 'syamraju@oxium.org',
  });
}

describe('mailbox / durable id uniqueness across restarts', () => {
  it('RandomIds does NOT overwrite or merge older mail after a restart', async () => {
    const file = tmpFile();

    // Boot 1: receive a message about "test signature".
    const svc1 = bootMailbox(file, new RandomIds());
    await svc1.receive({
      from: 'goutham@x.com',
      to: ['syamraju@oxium.org'],
      subject: 'test signature',
      body: 'sig',
      messageIdHeader: 'ext-1@x',
    });

    // Boot 2 (restart): fresh RandomIds, receive an UNRELATED message about "Test for Sooraj".
    const svc2 = bootMailbox(file, new RandomIds());
    await svc2.receive({
      from: 'sooraj@x.com',
      to: ['syamraju@oxium.org'],
      subject: 'Test for Sooraj',
      body: 'sooraj',
      messageIdHeader: 'ext-2@x',
    });

    // Both messages survive (no overwrite) and stay in separate threads (no merge).
    const inbox = await svc2.listFolder('Inbox');
    expect(inbox).toHaveLength(2);
    const subjects = inbox.map((t) => t.subject).sort();
    expect(subjects).toEqual(['Test for Sooraj', 'test signature']);
  });

  it('demonstrates the SequentialIds regression it replaces (compose ids collide on restart)', async () => {
    const file = tmpFile();

    // Boot 1: compose a message — mints id/threadId from the sequential counter.
    const svc1 = bootMailbox(file, new SequentialIds());
    const first = await svc1.sendComposed({
      to: ['a@x.com'],
      subject: 'first',
      body: 'one',
    });

    // Boot 2 (restart): the counter is back to 1, so a new compose re-issues the SAME ids.
    const svc2 = bootMailbox(file, new SequentialIds());
    const second = await svc2.sendComposed({
      to: ['b@x.com'],
      subject: 'second',
      body: 'two',
    });

    // The collision is real — this is the bug. (RandomIds avoids it; see the test above.)
    expect(second.id).toBe(first.id);
    const sent = await svc2.listFolder('Sent');
    // The second compose overwrote the first: only one message survives on disk.
    const total = sent.reduce((n, t) => n + t.messages.length, 0);
    expect(total).toBe(1);
  });
});
