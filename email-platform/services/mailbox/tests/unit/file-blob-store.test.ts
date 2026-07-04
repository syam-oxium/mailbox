import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileAttachmentBlobStore } from '../../src/adapters/outbound/file-blob-store';

const bytes = (s: string) => new TextEncoder().encode(s);

let dirs: string[] = [];
let seq = 0;
function tmpDir(): string {
  seq += 1;
  const d = join(tmpdir(), `ep-blob-${process.pid}-${seq}`);
  dirs.push(d);
  return d;
}
afterEach(async () => {
  for (const d of dirs) await fs.rm(d, { recursive: true, force: true });
  dirs = [];
});

describe('FileAttachmentBlobStore (SYS-MBX-003, durable)', () => {
  it('round-trips bytes + metadata with opaque ids and a stable sha256', async () => {
    const store = new FileAttachmentBlobStore(tmpDir());
    const { id, size, sha256 } = await store.put(bytes('hello'), {
      contentType: 'text/plain',
      filename: 'h.txt',
    });
    expect(id).toMatch(/^att_[A-Za-z0-9_-]+$/);
    expect(size).toBe(5);
    expect(sha256).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');

    const got = await store.get(id);
    expect(new TextDecoder().decode(got!.bytes)).toBe('hello');
    expect(got!.contentType).toBe('text/plain');
    expect(got!.filename).toBe('h.txt');
    expect(got!.size).toBe(5);
  });

  it('survives a "restart" — a fresh instance over the same dir reads the blob', async () => {
    const dir = tmpDir();
    const { id } = await new FileAttachmentBlobStore(dir).put(bytes('PNGDATA'), {
      contentType: 'image/png',
      filename: 'm.png',
    });
    const reopened = await new FileAttachmentBlobStore(dir).get(id);
    expect(new TextDecoder().decode(reopened!.bytes)).toBe('PNGDATA');
    expect(reopened!.contentType).toBe('image/png');
  });

  it('returns null for an unknown id and after delete', async () => {
    const store = new FileAttachmentBlobStore(tmpDir());
    expect(await store.get('att_missing')).toBeNull();
    const { id } = await store.put(bytes('x'), { contentType: 'text/plain', filename: 'x' });
    await store.delete(id);
    expect(await store.get(id)).toBeNull();
  });

  it('copies bytes out so the store is not mutated by the caller', async () => {
    const store = new FileAttachmentBlobStore(tmpDir());
    const { id } = await store.put(bytes('hello'), {
      contentType: 'text/plain',
      filename: 'h.txt',
    });
    const got = await store.get(id);
    got!.bytes[0] = 0; // mutate the returned copy…
    expect((await store.get(id))!.bytes[0]).toBe('hello'.charCodeAt(0)); // …store is unaffected
  });
});
