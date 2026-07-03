import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileDomainRepository } from '../lib/file-domain-repo';
import type { DomainRegistration } from '@email-platform/identity-directory';

const reg = (domain: string, token: string): DomainRegistration => ({
  domain,
  token,
  status: 'pending',
  verifiedAt: null,
  dkim: { selector: 'grovia', publicKey: 'PUB', privateKey: 'PRIV' },
});

let paths: string[] = [];
let seq = 0;
function tmpPath(name: string): string {
  seq += 1;
  const p = join(tmpdir(), `ep-domains-${name}-${process.pid}-${seq}.json`);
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

describe('FileDomainRepository', () => {
  it('persists a registration across separate instances (survives a "restart")', async () => {
    const path = tmpPath('persist');
    await new FileDomainRepository(path).save(reg('oxium.org', 'tok-1'));

    // A fresh instance models a new process reading the same file after a restart.
    const loaded = await new FileDomainRepository(path).get('oxium.org');
    expect(loaded?.token).toBe('tok-1');
    expect(loaded?.dkim.privateKey).toBe('PRIV');
  });

  it('is case-insensitive on the domain key and overwrites by domain', async () => {
    const r = new FileDomainRepository(tmpPath('case'));
    await r.save(reg('OXIUM.org', 'tok-a'));
    await r.save(reg('oxium.org', 'tok-b'));
    expect((await r.get('oxium.ORG'))?.token).toBe('tok-b');
    expect(await r.all()).toHaveLength(1);
  });

  it('starts empty when the file does not exist yet', async () => {
    const r = new FileDomainRepository(tmpPath('missing'));
    expect(await r.all()).toEqual([]);
    expect(await r.get('nope.com')).toBeNull();
  });

  it('writes the store with owner-only permissions (it holds DKIM private keys)', async () => {
    const path = tmpPath('perms');
    await new FileDomainRepository(path).save(reg('oxium.org', 'tok'));
    const stat = await fs.stat(path);
    expect(stat.mode & 0o777).toBe(0o600);
  });
});
