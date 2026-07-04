import { describe, it, expect } from 'vitest';
import { createIdentityDirectory } from '../../src/index';
import { GenesisAlreadyCompletedError, WeakGenesisFactorError } from '../../src/domain/genesis';

const goodGenesis = {
  email: 'root@acme.com',
  displayName: 'Root Admin',
  phishingResistant2sv: true,
  recoveryContact: 'security@acme.com',
};

describe('identity-directory / genesis bootstrap (UI-ADM-005, SYS-FND)', () => {
  it('makes the first secured account the super-admin', async () => {
    const { service } = createIdentityDirectory();
    expect(await service.genesisCompleted()).toBe(false);
    const admin = await service.bootstrapGenesis(goodGenesis);
    expect(admin.roles).toContain('super_admin');
    // The genesis admin chose their own password during setup — no forced change on first login.
    expect(admin.mustChangePassword).toBe(false);
    expect(await service.genesisCompleted()).toBe(true);
  });

  it('permanently disables the genesis flow once a super-admin exists', async () => {
    const { service } = createIdentityDirectory();
    await service.bootstrapGenesis(goodGenesis);
    await expect(
      service.bootstrapGenesis({ ...goodGenesis, email: 'second@acme.com' }),
    ).rejects.toBeInstanceOf(GenesisAlreadyCompletedError);
  });

  it('refuses genesis without a phishing-resistant 2SV factor (SYS-SEC-001)', async () => {
    const { service } = createIdentityDirectory();
    await expect(
      service.bootstrapGenesis({ ...goodGenesis, phishingResistant2sv: false }),
    ).rejects.toBeInstanceOf(WeakGenesisFactorError);
  });
});
