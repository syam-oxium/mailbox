import { describe, it, expect } from 'vitest';
import {
  planRouting,
  resolveLocalRecipient,
  type RoutingTable,
  type LocalRecipientPolicy,
} from '@email-platform/transport-routing';

const table: RoutingTable = {
  localDomains: new Set(['acme.example']),
  relays: new Map(),
  defaultMode: 'direct',
};

/** SYS-TRN-003 — catch-all / explicit-reject for unrecognized recipients. */
describe('Catch-all / reject policy (SYS-TRN-003)', () => {
  const known = new Set(['ada@acme.example']);

  it('delivers to a known mailbox', () => {
    const policy: LocalRecipientPolicy = { knownMailboxes: known, unknownPolicy: 'reject' };
    const d = resolveLocalRecipient('ada@acme.example', policy);
    expect(d).toMatchObject({ deliverTo: 'ada@acme.example', rejected: false });
  });

  it('rejects an unknown recipient when policy is reject', () => {
    const policy: LocalRecipientPolicy = { knownMailboxes: known, unknownPolicy: 'reject' };
    const d = resolveLocalRecipient('ghost@acme.example', policy);
    expect(d).toMatchObject({ deliverTo: null, rejected: true, reason: 'unknown-recipient' });
  });

  it('routes an unknown recipient to the catch-all when configured', () => {
    const policy: LocalRecipientPolicy = {
      knownMailboxes: known,
      unknownPolicy: 'catch-all',
      catchAll: 'catchall@acme.example',
    };
    const d = resolveLocalRecipient('ghost@acme.example', policy);
    expect(d).toMatchObject({ deliverTo: 'catchall@acme.example', rejected: false });
  });
});

/** SYS-TRN-004 — split routing: local vs outbound classified separately. */
describe('Split routing (SYS-TRN-004)', () => {
  it('separates local, outbound and invalid recipients', () => {
    const plan = planRouting(['ada@acme.example', 'ext@partner.com', 'nope@@bad'], table);
    expect(plan.local.map((d) => d.address)).toEqual(['ada@acme.example']);
    expect(plan.outbound.map((d) => d.address)).toEqual(['ext@partner.com']);
    expect(plan.invalid.map((d) => d.address)).toEqual(['nope@@bad']);
  });
});
