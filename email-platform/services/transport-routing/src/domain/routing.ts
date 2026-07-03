import { EmailAddress } from '@email-platform/domain-core';

/** Routing decision for a single recipient (Doc-1 CAP-RTE / SYS-RTE-001). */
export type RouteKind = 'local' | 'relay' | 'remote' | 'invalid';

export interface RouteDecision {
  address: string;
  kind: RouteKind;
  target?: string;
}

export interface RoutingTable {
  /** Domains hosted by this deployment — delivered to local mailboxes. */
  localDomains: Set<string>;
  /** Per-domain smart-host overrides (domain -> relay host). */
  relays: Map<string, string>;
  /** Global sending mode default. */
  defaultMode: 'relay' | 'direct';
  /** Global smart-host when defaultMode = relay. */
  defaultRelay?: string;
}

/**
 * Policy for local-domain recipients that don't match a provisioned mailbox (SYS-TRN-003).
 * Either route them to a catch-all mailbox, or explicitly reject them.
 */
export interface LocalRecipientPolicy {
  /** Lower-cased full addresses known to this deployment. */
  knownMailboxes: Set<string>;
  unknownPolicy: 'reject' | 'catch-all';
  catchAll?: string;
}

export interface LocalDeliveryDecision {
  address: string;
  /** Mailbox to deliver to, or null when rejected. */
  deliverTo: string | null;
  rejected: boolean;
  reason?: 'unknown-recipient';
}

/**
 * Resolve a local-domain recipient against the known-mailbox set, applying the catch-all/reject
 * policy for unrecognized recipients (SYS-TRN-003).
 */
export function resolveLocalRecipient(
  address: string,
  policy: LocalRecipientPolicy,
): LocalDeliveryDecision {
  const normalized = address.trim().toLowerCase();
  if (policy.knownMailboxes.has(normalized)) {
    return { address, deliverTo: normalized, rejected: false };
  }
  if (policy.unknownPolicy === 'catch-all' && policy.catchAll) {
    return { address, deliverTo: policy.catchAll.toLowerCase(), rejected: false };
  }
  return { address, deliverTo: null, rejected: true, reason: 'unknown-recipient' };
}

export function classifyRecipient(address: string, table: RoutingTable): RouteDecision {
  const parsed = EmailAddress.parse(address);
  if (!parsed.ok) return { address, kind: 'invalid' };
  const domain = parsed.value.domain.value.toLowerCase();

  if (table.localDomains.has(domain)) return { address, kind: 'local' };

  const relay = table.relays.get(domain);
  if (relay) return { address, kind: 'relay', target: relay };

  if (table.defaultMode === 'relay' && table.defaultRelay) {
    return { address, kind: 'relay', target: table.defaultRelay };
  }
  return { address, kind: 'remote', target: `mx:${domain}` };
}
