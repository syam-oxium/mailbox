import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { InMemoryCredentialStore, FileCredentialStore } from './credential-store';

let paths: string[] = [];
let seq = 0;
function tmp(): string {
  seq += 1;
  const p = join(tmpdir(), `ep-creds-${process.pid}-${seq}.json`);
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

describe('InMemoryCredentialStore', () => {
  it('sets and verifies a password (case-insensitive email)', async () => {
    const s = new InMemoryCredentialStore();
    await s.setPassword('Admin@Oxium.org', 'pw12345');
    expect(await s.verify('admin@oxium.org', 'pw12345')).toBe(true);
    expect(await s.verify('admin@oxium.org', 'wrong')).toBe(false);
    expect(await s.has('admin@oxium.org')).toBe(true);
  });
});

describe('FileCredentialStore', () => {
  it('persists across instances (survives a restart)', async () => {
    const path = tmp();
    await new FileCredentialStore(path).setPassword('a@oxium.org', 'secret1');
    expect(await new FileCredentialStore(path).verify('a@oxium.org', 'secret1')).toBe(true);
  });

  it('reader sees a writer\'s update without a restart (mtime-aware, cross-process)', async () => {
    const path = tmp();
    const writer = new FileCredentialStore(path);
    const reader = new FileCredentialStore(path);
    await writer.setPassword('a@oxium.org', 'first');
    expect(await reader.verify('a@oxium.org', 'first')).toBe(true);
    // writer provisions a NEW account after the reader already cached
    await writer.setPassword('b@oxium.org', 'second');
    expect(await reader.verify('b@oxium.org', 'second')).toBe(true);
  });

  it('returns false for unknown accounts', async () => {
    expect(await new FileCredentialStore(tmp()).verify('nobody@oxium.org', 'x')).toBe(false);
  });
});
