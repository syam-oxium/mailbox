export * from './domain/shared-mailbox';
export * from './domain/conversation';
export * from './domain/presence';
export * from './domain/sla';
export * from './application/shared-mailbox-service';
export type { SmbRepo, RealtimePort, Clock, IdGenerator } from './ports/outbound/ports';
export {
  InMemorySmbRepo,
  InProcessRealtime,
  SystemClock,
  SequentialIds,
} from './adapters/outbound/in-memory';

import { SharedMailboxService, type SmbDeps } from './application/shared-mailbox-service';
import {
  InMemorySmbRepo,
  InProcessRealtime,
  SystemClock,
  SequentialIds,
} from './adapters/outbound/in-memory';

export function createSharedMailbox(overrides: Partial<SmbDeps> = {}): {
  service: SharedMailboxService;
  repo: InMemorySmbRepo;
  realtime: InProcessRealtime;
} {
  const repo = (overrides.repo as InMemorySmbRepo) ?? new InMemorySmbRepo();
  const realtime = (overrides.realtime as InProcessRealtime) ?? new InProcessRealtime();
  const deps: SmbDeps = {
    repo,
    realtime,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
  };
  return { service: new SharedMailboxService(deps), repo, realtime };
}
