export * from './domain/posture';
export * from './domain/warming';
export * from './domain/monitoring';
export * from './domain/relay';
export * from './domain/programs';
export * from './application/reputation-service';

import { ReputationService } from './application/reputation-service';

export function createReputation(): ReputationService {
  return new ReputationService();
}
