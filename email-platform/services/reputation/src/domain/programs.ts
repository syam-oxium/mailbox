/**
 * Reputation / certification / allowlisting program evaluation (Doc-1 SYS-REP-007):
 * evaluate available programs and adopt those that materially help.
 */

export type ProgramType = 'feedback-loop' | 'certification' | 'allowlist' | 'monitoring';

export interface ReputationProgram {
  name: string;
  type: ProgramType;
  /** Estimated deliverability/reputation benefit, 0–1. */
  benefit: number;
  /** Relative effort/cost, 0–1. */
  cost: number;
}

export interface ProgramDecision extends ReputationProgram {
  adopt: boolean;
  rationale: string;
}

/** Adopt when benefit is material and clearly outweighs cost. */
export function evaluatePrograms(
  programs: ReputationProgram[],
  benefitThreshold = 0.5,
): ProgramDecision[] {
  return programs.map((p) => {
    const materiallyHelps = p.benefit >= benefitThreshold && p.benefit - p.cost >= 0.2;
    return {
      ...p,
      adopt: materiallyHelps,
      rationale: materiallyHelps
        ? `Adopt: benefit ${p.benefit.toFixed(2)} materially exceeds cost ${p.cost.toFixed(2)}.`
        : `Skip: benefit ${p.benefit.toFixed(2)} does not materially exceed cost ${p.cost.toFixed(2)}.`,
    };
  });
}
