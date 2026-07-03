import {
  assertValidPosture,
  evaluatePosture,
  tableStakesComplete,
  type ReputationDecision,
  type TableStakes,
} from '../domain/posture';
import { generateWarmingPlan, withinWarmingCap, type WarmingDay } from '../domain/warming';
import {
  evaluateSendingStatus,
  type ReputationSample,
  type ReputationState,
} from '../domain/monitoring';

export class ReputationService {
  private decision?: ReputationDecision;
  private tableStakes?: TableStakes;
  private warmingPlan: WarmingDay[] = [];
  private samples: ReputationSample[] = [];

  // SYS-REP-001/002/004/008
  configurePosture(decision: ReputationDecision, tableStakes: TableStakes): void {
    assertValidPosture(decision, tableStakes);
    this.decision = decision;
    this.tableStakes = tableStakes;
  }

  posture(): { decision?: ReputationDecision; tableStakesComplete: boolean } {
    return {
      decision: this.decision,
      tableStakesComplete: this.tableStakes ? tableStakesComplete(this.tableStakes) : false,
    };
  }

  evaluatePosture(decision: ReputationDecision, tableStakes: TableStakes) {
    return evaluatePosture(decision, tableStakes);
  }

  // SYS-REP-003
  planWarming(startVolume: number, targetVolume: number, days: number): WarmingDay[] {
    this.warmingPlan = generateWarmingPlan(startVolume, targetVolume, days);
    return this.warmingPlan;
  }

  canSendVolume(day: number, volume: number): boolean {
    return withinWarmingCap(this.warmingPlan, day, volume);
  }

  // SYS-REP-005/006
  recordSample(sample: ReputationSample): ReputationState {
    this.samples.push(sample);
    return evaluateSendingStatus(this.samples);
  }

  sendingStatus(): ReputationState {
    return evaluateSendingStatus(this.samples);
  }
}
