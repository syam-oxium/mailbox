import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileMailboxRepo } from '../../src/adapters/outbound/file-store';
import type { StoredMessage } from '../../src/domain/message';

const msg = (id: string, subject: string): StoredMessage =>
  ({
    id,
    threadId: `t-${id}`,
    from: 'sender@partner.com',
    to: ['me@oxium.org'],
    subject,
    body: 'hi',
    folder: 'Inbox',
    receivedAt: '2026-07-02T00:00:00.000Z',
    read: false,
    starred: false,
    labelIds: [],
    attachments: [],
  }) as unknown as StoredMessage;

let paths: string[] = [];
let seq = 0;
function tmp(): string {
  seq += 1;
  const p = join(tmpdir(), `ep-mbx-${process.pid}-${seq}.json`);
  paths.push(p);
  return p;
}
afterEach(async () => {
  for (const p of paths) {
    await fs.rm(p, { force: true });
    await fs.rm(`${p}.tmp`, { force: true });
  }
  paths = [];
});

describe('FileMailboxRepo', () => {
  it('persists messages across instances (mail survives a restart)', async () => {
    const path = tmp();
    await new FileMailboxRepo(path).saveMessage(msg('m1', 'Q3 roadmap'));
    const reopened = new FileMailboxRepo(path);
    expect((await reopened.getMessage('m1'))?.subject).toBe('Q3 roadmap');
    expect(await reopened.messages()).toHaveLength(1);
  });

  it('upserts by id and deletes', async () => {
    const r = new FileMailboxRepo(tmp());
    await r.saveMessage(msg('m1', 'v1'));
    await r.saveMessage(msg('m1', 'v2'));
    expect(await r.messages()).toHaveLength(1);
    expect((await r.getMessage('m1'))?.subject).toBe('v2');
    await r.deleteMessage('m1');
    expect(await r.getMessage('m1')).toBeNull();
  });

  it('starts empty and returns default settings when the file is absent', async () => {
    const r = new FileMailboxRepo(tmp());
    expect(await r.messages()).toEqual([]);
    const settings = await r.getSettings();
    expect(settings).toBeTruthy();
  });

  it('persists settings across instances', async () => {
    const path = tmp();
    const r = new FileMailboxRepo(path);
    const s = await r.getSettings();
    await r.saveSettings({ ...s, signatureHtml: '<p>Best, Sam</p>' });
    expect((await new FileMailboxRepo(path).getSettings()).signatureHtml).toBe('<p>Best, Sam</p>');
  });
});
