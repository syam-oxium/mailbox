export * from './domain/stamp';
export * from './domain/duty';
export * from './application/e-stamping-service';
export type {
  Clock,
  EStampGateway,
  GatewayAcquireRequest,
  GatewayAcquireResult,
  GatewayStatusResult,
  IdGenerator,
  StampBlobStore,
  StampRepo,
  StoredStampBlob,
} from './ports/outbound/repositories';
export {
  InMemoryStampBlobStore,
  InMemoryStampRepo,
  RandomIds,
  SequentialIds,
  SimulatedEStampGateway,
  SystemClock,
} from './adapters/outbound/in-memory';
export { FileStampRepo } from './adapters/outbound/file-store';
export { FileStampBlobStore } from './adapters/outbound/file-blob-store';
export { HttpEStampGateway, type HttpEStampGatewayConfig } from './adapters/outbound/http-gateway';

import { EStampingService, type EStampingDeps } from './application/e-stamping-service';
import {
  InMemoryStampBlobStore,
  InMemoryStampRepo,
  RandomIds,
  SimulatedEStampGateway,
  SystemClock,
} from './adapters/outbound/in-memory';
import { HttpEStampGateway } from './adapters/outbound/http-gateway';
import type { EStampGateway } from './ports/outbound/repositories';

/**
 * The provider gateway from env: live HTTP client when ESTAMP_API_URL + ESTAMP_CLIENT_ID +
 * ESTAMP_CLIENT_SECRET are all set, else the simulated issuer (demo/dev).
 */
export function gatewayFromEnv(env: Record<string, string | undefined>): EStampGateway {
  const apiBaseUrl = env.ESTAMP_API_URL?.trim();
  const clientId = env.ESTAMP_CLIENT_ID?.trim();
  const clientSecret = env.ESTAMP_CLIENT_SECRET?.trim();
  if (apiBaseUrl && clientId && clientSecret) {
    return new HttpEStampGateway({
      apiBaseUrl,
      clientId,
      clientSecret,
      scope: env.ESTAMP_SCOPE?.trim() || undefined,
    });
  }
  return new SimulatedEStampGateway();
}

/** In-memory defaults for tests/demo; production overrides repo, blobs, gateway. */
export function createEStamping(overrides: Partial<EStampingDeps> = {}): {
  service: EStampingService;
  deps: EStampingDeps;
} {
  const deps: EStampingDeps = {
    repo: overrides.repo ?? new InMemoryStampRepo(),
    blobs: overrides.blobs ?? new InMemoryStampBlobStore(),
    gateway: overrides.gateway ?? new SimulatedEStampGateway(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
  };
  return { service: new EStampingService(deps), deps };
}
