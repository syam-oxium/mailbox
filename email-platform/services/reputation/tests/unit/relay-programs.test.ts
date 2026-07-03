import { describe, it, expect } from 'vitest';
import {
  assertRelayPortable,
  buildRelayPosture,
  migrationToOwnIpPlan,
  evaluatePrograms,
} from '../../src/index';

describe('relay integration + migration path (SYS-REP-004)', () => {
  it('requires retaining own domains + DKIM so reputation stays portable', () => {
    expect(() =>
      assertRelayPortable({
        provider: 'relayco',
        retainOwnDomains: false,
        retainOwnDkim: true,
        dedicatedIp: false,
      }),
    ).toThrow(/portable/);
  });

  it('builds a posture with a documented migration path and accepted dependency', () => {
    const posture = buildRelayPosture(
      { provider: 'relayco', retainOwnDomains: true, retainOwnDkim: true, dedicatedIp: false },
      'Faster time-to-market; revisit at scale.',
    );
    expect(posture.migrationPath).toHaveLength(5);
    expect(posture.migrationPath[0]!.name).toMatch(/dedicated IP/i);
    expect(posture.dependencyAccepted.accepted).toBe(true);
  });

  it('migration plan ends by decommissioning the relay', () => {
    expect(migrationToOwnIpPlan().at(-1)?.name).toMatch(/Decommission/);
  });
});

describe('reputation program evaluation (SYS-REP-007)', () => {
  it('adopts programs that materially help and skips marginal ones', () => {
    const decisions = evaluatePrograms([
      { name: 'Google Postmaster', type: 'monitoring', benefit: 0.8, cost: 0.1 },
      { name: 'Expensive cert', type: 'certification', benefit: 0.55, cost: 0.5 },
    ]);
    expect(decisions[0]!.adopt).toBe(true);
    expect(decisions[1]!.adopt).toBe(false);
  });
});
