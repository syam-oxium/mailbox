export * from './domain/migration-job';
export * from './domain/sending-sources';
export * from './domain/relay-and-scopes';
export * from './application/migration-service';

import {
  MigrationService,
  type MigrationDeps,
  type IdGenerator,
} from './application/migration-service';
import type { AuthStackState } from './domain/sending-sources';
import type { RelayPolicy } from './domain/relay-and-scopes';

class SequentialIds implements IdGenerator {
  private n = 0;
  next(prefix: string): string {
    this.n += 1;
    return `${prefix}-${this.n}`;
  }
}

export function createMigration(overrides: Partial<MigrationDeps> = {}): MigrationService {
  const authStack: AuthStackState = overrides.authStack ?? {
    orgDomain: 'acme.com',
    spfIncludes: [],
    dkimSelectors: ['default'],
  };
  const relayPolicy: RelayPolicy = overrides.relayPolicy ?? {
    allowedIps: [],
    requireAuth: true,
  };
  return new MigrationService({
    ids: overrides.ids ?? new SequentialIds(),
    authStack,
    relayPolicy,
  });
}
