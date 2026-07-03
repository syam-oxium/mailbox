export * from './domain/telemetry';
export * from './domain/suppression';
export * from './domain/unsubscribe';
export * from './domain/send-limits';
export * from './application/deliverability-service';

import {
  DeliverabilityService,
  type DeliverabilityDeps,
  type BlocklistMonitor,
  type Clock,
} from './application/deliverability-service';

class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

class EmptyBlocklist implements BlocklistMonitor {
  async listings(): Promise<{ entity: string; blocklist: string }[]> {
    return [];
  }
}

export function createDeliverability(
  overrides: Partial<DeliverabilityDeps> = {},
): DeliverabilityService {
  return new DeliverabilityService({
    clock: overrides.clock ?? new SystemClock(),
    blocklist: overrides.blocklist ?? new EmptyBlocklist(),
  });
}
