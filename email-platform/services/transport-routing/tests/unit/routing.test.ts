import { describe, it, expect } from 'vitest';
import { planRouting, type RoutingTable } from '../../src/index';

const table: RoutingTable = {
  localDomains: new Set(['acme.com']),
  relays: new Map([['partner.com', 'relay.partner.example']]),
  defaultMode: 'relay',
  defaultRelay: 'smart-host.example',
};

describe('transport-routing (CAP-RTE / SYS-RTE-001)', () => {
  it('routes local, relay-override, default-relay, and invalid recipients', () => {
    const plan = planRouting(
      ['alice@acme.com', 'pat@partner.com', 'sam@external.net', 'bad-address'],
      table,
    );
    expect(plan.local.map((d) => d.address)).toEqual(['alice@acme.com']);
    expect(plan.invalid.map((d) => d.address)).toEqual(['bad-address']);

    const partner = plan.outbound.find((d) => d.address === 'pat@partner.com');
    expect(partner).toMatchObject({ kind: 'relay', target: 'relay.partner.example' });

    const external = plan.outbound.find((d) => d.address === 'sam@external.net');
    expect(external).toMatchObject({ kind: 'relay', target: 'smart-host.example' });
  });

  it('falls back to direct MX when no relay is configured', () => {
    const direct: RoutingTable = {
      localDomains: new Set(['acme.com']),
      relays: new Map(),
      defaultMode: 'direct',
    };
    const plan = planRouting(['sam@external.net'], direct);
    expect(plan.outbound[0]).toMatchObject({ kind: 'remote', target: 'mx:external.net' });
  });
});
