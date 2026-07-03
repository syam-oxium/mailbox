import { describe, it, expect, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { User, OrgUnit } from '@email-platform/identity-directory';
import type { UserId, OrgUnitId } from '@email-platform/domain-core';
import { FileUserRepository, FileOrgUnitRepository } from '../lib/file-identity-repos';

const user = (id: string, email: string, superAdmin = false): User => ({
  id: id as UserId,
  email,
  displayName: email.split('@')[0],
  roles: superAdmin ? ['super_admin'] : ['user'],
  orgUnitId: null,
  status: 'active',
  phishingResistant2sv: superAdmin,
  createdAt: '2026-07-02T00:00:00.000Z',
});

let paths: string[] = [];
let seq = 0;
function tmp(name: string): string {
  seq += 1;
  const p = join(tmpdir(), `ep-identity-${name}-${process.pid}-${seq}.json`);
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

describe('FileUserRepository', () => {
  it('persists users across instances (admin login survives a restart)', async () => {
    const path = tmp('users');
    await new FileUserRepository(path).save(user('u1', 'admin@oxium.org', true));
    const fresh = new FileUserRepository(path);
    expect((await fresh.findById('u1'))?.email).toBe('admin@oxium.org');
    expect(await fresh.countSuperAdmins()).toBe(1);
  });

  it('findByEmail is case-insensitive', async () => {
    const r = new FileUserRepository(tmp('email'));
    await r.save(user('u1', 'Admin@Oxium.org', true));
    expect((await r.findByEmail('admin@oxium.org'))?.id).toBe('u1');
  });

  it('counts super-admins and lists all users', async () => {
    const r = new FileUserRepository(tmp('count'));
    await r.save(user('u1', 'a@oxium.org', true));
    await r.save(user('u2', 'b@oxium.org', false));
    expect(await r.countSuperAdmins()).toBe(1);
    expect(await r.list()).toHaveLength(2);
  });
});

describe('FileOrgUnitRepository', () => {
  it('persists org units across instances', async () => {
    const path = tmp('ou');
    const ou: OrgUnit = { id: 'ou1' as OrgUnitId, name: 'Engineering', parentId: null };
    await new FileOrgUnitRepository(path).save(ou);
    expect((await new FileOrgUnitRepository(path).get('ou1'))?.name).toBe('Engineering');
  });
});
