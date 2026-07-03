/**
 * Outbound relay integration + migration-to-own-IP path (Doc-1 SYS-REP-004).
 * If we send via a relay, we must retain our own domains/DKIM (so reputation is portable), document
 * a migration path to a dedicated IP, and record the relay as an accepted dependency.
 */

export interface RelayConfig {
  provider: string;
  /** Mail is sent from our own domains (not the relay's) so domain reputation is ours. */
  retainOwnDomains: boolean;
  /** We sign with our own DKIM keys (not the relay's) so we can move providers. */
  retainOwnDkim: boolean;
  dedicatedIp: boolean;
}

export interface MigrationStage {
  step: number;
  name: string;
  description: string;
}

export interface RelayPosture {
  config: RelayConfig;
  migrationPath: MigrationStage[];
  dependencyAccepted: { accepted: true; rationale: string };
}

/** A relay posture is only valid if reputation remains portable (own domains + own DKIM). */
export function assertRelayPortable(config: RelayConfig): void {
  if (!config.retainOwnDomains || !config.retainOwnDkim) {
    throw new Error(
      'Relay must retain our own domains and DKIM keys so reputation stays portable.',
    );
  }
}

export function migrationToOwnIpPlan(): MigrationStage[] {
  return [
    {
      step: 1,
      name: 'Provision dedicated IP',
      description: 'Acquire dedicated IP(s) with PTR/rDNS.',
    },
    { step: 2, name: 'Warm up', description: 'Gradually ramp volume per the warming schedule.' },
    {
      step: 3,
      name: 'Split traffic',
      description: 'Shift a percentage of streams to the owned IP and monitor.',
    },
    {
      step: 4,
      name: 'Cutover',
      description: 'Move remaining traffic; keep the relay as fallback.',
    },
    {
      step: 5,
      name: 'Decommission relay',
      description: 'Remove relay once owned-IP reputation is stable.',
    },
  ];
}

export function buildRelayPosture(config: RelayConfig, rationale: string): RelayPosture {
  assertRelayPortable(config);
  return {
    config,
    migrationPath: migrationToOwnIpPlan(),
    dependencyAccepted: { accepted: true, rationale },
  };
}
