import { describe, it, expect, afterEach, vi } from 'vitest';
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

  it('FAILS LOUD on a corrupt mailbox file instead of reading it as empty', async () => {
    // A corrupt/unreadable file must throw: silently treating it as an empty mailbox means the
    // very next write persists an EMPTY document over the user's real mail (same fail-loud
    // rationale as identity-directory's JsonKeyedStore).
    const path = tmp();
    await fs.writeFile(path, '{ this is not json', 'utf8');
    const repo = new FileMailboxRepo(path);
    await expect(repo.messages()).rejects.toThrow();
    // The corrupt file must be left untouched (no destructive overwrite happened).
    expect(await fs.readFile(path, 'utf8')).toBe('{ this is not json');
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

  it('round-trips managed signatures and the default id', async () => {
    const path = tmp();
    const r = new FileMailboxRepo(path);
    const s = await r.getSettings();
    await r.saveSettings({
      ...s,
      signatures: [
        { id: 'sig-1', name: 'Work', html: '<p>Best, Sam</p>', fromAddresses: ['sam@acme.com'] },
      ],
      defaultSignatureId: 'sig-1',
    });
    const reopened = await new FileMailboxRepo(path).getSettings();
    expect(reopened.signatures).toHaveLength(1);
    expect(reopened.signatures[0]).toEqual({
      id: 'sig-1',
      name: 'Work',
      html: '<p>Best, Sam</p>',
      fromAddresses: ['sam@acme.com'],
    });
    expect(reopened.defaultSignatureId).toBe('sig-1');
  });

  it('back-fills new signature fields for a settings blob written before they existed', async () => {
    const path = tmp();
    // Simulate an older on-disk document with no signatures/defaultSignatureId keys.
    await fs.writeFile(
      path,
      JSON.stringify({ settings: { signatureHtml: '<p>Legacy</p>', theme: 'dark' } }),
    );
    const settings = await new FileMailboxRepo(path).getSettings();
    expect(settings.signatureHtml).toBe('<p>Legacy</p>');
    expect(settings.signatures).toEqual([]); // default-merged on load
    expect(settings.defaultSignatureId).toBeNull();
  });
});

describe('FileMailboxRepo — a failed write must not poison the store', () => {
  it('keeps persisting after one write rejects', async () => {
    const path = tmp();
    const repo = new FileMailboxRepo(path);

    // First write fails the way a full disk does: the atomic rename cannot complete.
    const rename = fs.rename;
    const failing = vi
      .spyOn(fs, 'rename')
      .mockRejectedValueOnce(
        Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }),
      );
    await expect(repo.saveMessage(msg('m1', 'first'))).rejects.toThrow(/ENOSPC/);
    failing.mockRestore();
    expect(fs.rename).toBe(rename);

    // The very next write must actually reach disk. Before the fix, `writeChain` was left rejected
    // and every later `.then` was skipped — the call resolved-as-rejected and NOTHING was ever
    // written again for the lifetime of the process, silently losing all subsequent mail.
    await repo.saveMessage(msg('m2', 'second'));

    const reloaded = new FileMailboxRepo(path);
    expect((await reloaded.messages()).map((m) => m.id).sort()).toEqual(['m1', 'm2']);
  });
});
