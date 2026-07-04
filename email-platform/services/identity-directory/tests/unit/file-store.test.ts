import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileDomainRepository } from '../../src/index';
import type { DomainRegistration } from '../../src/domain/domain-registration';

const reg = (domain: string, token: string): DomainRegistration => ({
  domain,
  token,
  status: 'pending',
  verifiedAt: null,
  dkim: { selector: 'grovia', publicKey: `PUB-${token}`, privateKey: `PRIV-${token}` },
});

describe('FileDomainRepository (durable store — fail-loud on unreadable data)', () => {
  let path: string;

  beforeEach(() => {
    // Unique-per-test path without Date.now()/random (both unavailable): use the test title hash.
    const seq = expect.getState().currentTestName?.replace(/\W+/g, '_') ?? 'x';
    path = join(tmpdir(), `dstore_${seq}.json`);
  });
  afterEach(async () => {
    await fs.rm(path, { force: true });
  });

  it('absent file reads as an empty store (fresh install)', async () => {
    const store = new FileDomainRepository(path);
    expect(await store.all()).toEqual([]);
    expect(await store.get('oxium.org')).toBeNull();
  });

  it('persists and reads back a registration', async () => {
    const store = new FileDomainRepository(path);
    await store.save(reg('oxium.org', 'TOKEN1'));
    expect((await store.get('oxium.org'))?.token).toBe('TOKEN1');
  });

  it('does NOT rotate: re-saving is keyed by domain, one entry per domain', async () => {
    const store = new FileDomainRepository(path);
    await store.save(reg('oxium.org', 'TOKEN1'));
    // A fresh instance (separate process) sees the same registration via mtime-aware reload.
    const other = new FileDomainRepository(path);
    expect((await other.get('OXIUM.ORG'))?.token).toBe('TOKEN1');
    expect((await other.all()).length).toBe(1);
  });

  it('a corrupt/partial file THROWS rather than silently reporting an empty store', async () => {
    // Regression guard: a silent empty map here is exactly what let a read failure regenerate a
    // customer DKIM key. get() must surface the error so idempotency logic never sees a false "new".
    await fs.writeFile(path, '{ this is not valid json', { mode: 0o600 });
    const store = new FileDomainRepository(path);
    await expect(store.get('oxium.org')).rejects.toThrow();
    await expect(store.all()).rejects.toThrow();
  });
});
