export * from './domain/outbound-message';
export * from './domain/retry';
export * from './domain/dsn';
export * from './domain/attachment-policy';
export * from './application/mta-service';
export type {
  Clock,
  IdGenerator,
  TransportPort,
  QueueStore,
  DkimSigner,
  SendEnvelope,
  RecipientOutcome,
} from './ports/outbound/ports';
export {
  InMemoryQueue,
  LoopbackTransport,
  CryptoDkimSigner,
  SystemClock,
  SequentialIds,
  type LoopbackRule,
} from './adapters/outbound/in-memory';

import { MtaService, type MtaDeps } from './application/mta-service';
import {
  InMemoryQueue,
  LoopbackTransport,
  CryptoDkimSigner,
  SystemClock,
  SequentialIds,
} from './adapters/outbound/in-memory';

export function createMta(overrides: Partial<MtaDeps> = {}): MtaService {
  const deps: MtaDeps = {
    queue: overrides.queue ?? new InMemoryQueue(),
    transport: overrides.transport ?? new LoopbackTransport(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
    signer: overrides.signer ?? new CryptoDkimSigner(),
    postmaster: overrides.postmaster ?? 'postmaster@localhost',
    ...(overrides.onDsn ? { onDsn: overrides.onDsn } : {}),
  };
  return new MtaService(deps);
}
