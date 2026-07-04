/**
 * SYS-FND-001 — DNS provider detection (pure).
 *
 * A domain's NS hosts betray who manages its DNS: registrars and DNS hosts serve zones from
 * well-known nameserver fleets (GoDaddy → *.domaincontrol.com, Cloudflare → *.ns.cloudflare.com,
 * Route 53 → ns-*.awsdns-NN.*, …). Mapping NS → provider lets the console deep-link the owner
 * straight into their DNS editor and pre-select the Domain Connect flow where the provider
 * supports it.
 *
 * This module is PURE: it only classifies NS host strings. The NS lookup itself lives behind the
 * DnsVerifierPort; Domain Connect discovery lives behind the DomainConnectSettingsPort.
 */

import { normalizeName } from './dns-records';

export interface DnsProviderInfo {
  /** Stable identifier, e.g. 'godaddy'. */
  id: string;
  /** Human-facing provider name shown in the console. */
  displayName: string;
  /** Deep link into the provider's DNS management screen for `domain` (best-effort). */
  dnsManagementUrl(domain: string): string;
  /** Whether the provider implements the Domain Connect protocol (one-click record setup). */
  supportsDomainConnect: boolean;
}

/** How a provider's nameserver fleet is recognized. */
interface NsMatchRule {
  /** Match when the NS host equals the suffix or ends with '.<suffix>'. */
  suffixes?: readonly string[];
  /** Match when the substring appears anywhere in the NS host (per-zone fleets like awsdns-NN). */
  infixes?: readonly string[];
}

/**
 * Nameserver hosts that signal a PARKED domain rather than a deliberately chosen DNS host.
 * dns-parking.com is Hostinger's default/parking fleet — we still attribute it to Hostinger (that
 * is where the owner logs in to change it) but expose the parking signal separately so the UI can
 * warn that the domain is not actually configured yet.
 */
export const PARKING_NS_SUFFIXES: ReadonlySet<string> = new Set(['dns-parking.com']);

/** True when every resolvable signal says the domain sits on parking nameservers. */
export function isParkingNs(nsHosts: string[]): boolean {
  if (nsHosts.length === 0) return false;
  return nsHosts.every((raw) => {
    const host = normalizeName(raw);
    return [...PARKING_NS_SUFFIXES].some((s) => host === s || host.endsWith(`.${s}`));
  });
}

/**
 * The provider table, in tie-break priority order (first entry wins a tied vote). Deep links are
 * best-effort: providers reshuffle console URLs, so each falls back gracefully to a screen that at
 * least lands the owner inside the right account.
 */
const PROVIDERS: ReadonlyArray<{ info: DnsProviderInfo; rule: NsMatchRule }> = [
  {
    info: {
      id: 'godaddy',
      displayName: 'GoDaddy',
      dnsManagementUrl: (domain) =>
        `https://dcc.godaddy.com/control/portfolio/${domain}/settings?tab=dns`,
      supportsDomainConnect: true,
    },
    rule: { suffixes: ['domaincontrol.com'] },
  },
  {
    info: {
      id: 'cloudflare',
      displayName: 'Cloudflare',
      // Cloudflare resolves :account/:zone itself after login; no per-domain path exists.
      dnsManagementUrl: () => 'https://dash.cloudflare.com/?to=/:account/:zone/dns',
      supportsDomainConnect: true,
    },
    rule: { suffixes: ['ns.cloudflare.com'] },
  },
  {
    info: {
      id: 'namecheap',
      displayName: 'Namecheap',
      dnsManagementUrl: (domain) =>
        `https://ap.www.namecheap.com/domains/domaincontrolpanel/${domain}/advancedns`,
      supportsDomainConnect: false,
    },
    rule: { suffixes: ['registrar-servers.com'] },
  },
  {
    info: {
      id: 'route53',
      displayName: 'Amazon Route 53',
      dnsManagementUrl: () => 'https://console.aws.amazon.com/route53',
      supportsDomainConnect: false,
    },
    rule: { infixes: ['awsdns-'] },
  },
  {
    info: {
      id: 'hostinger',
      displayName: 'Hostinger',
      dnsManagementUrl: () => 'https://hpanel.hostinger.com',
      supportsDomainConnect: false,
    },
    rule: { suffixes: ['dns-parking.com', 'hostinger.com'] },
  },
  {
    info: {
      id: 'ionos',
      displayName: 'IONOS',
      dnsManagementUrl: () => 'https://my.ionos.com',
      supportsDomainConnect: true,
    },
    rule: { infixes: ['ui-dns.'] },
  },
  {
    info: {
      id: 'squarespace',
      displayName: 'Squarespace',
      dnsManagementUrl: (domain) => `https://account.squarespace.com/domains/managed/${domain}`,
      supportsDomainConnect: false,
    },
    rule: { suffixes: ['squarespacedns.com'] },
  },
  {
    info: {
      id: 'wix',
      displayName: 'Wix',
      dnsManagementUrl: () => 'https://manage.wix.com/account/domains',
      supportsDomainConnect: false,
    },
    rule: { suffixes: ['wixdns.net'] },
  },
  {
    info: {
      id: 'porkbun',
      displayName: 'Porkbun',
      dnsManagementUrl: () => 'https://porkbun.com/account/domainsSpeedy',
      supportsDomainConnect: false,
    },
    rule: { suffixes: ['porkbun.com'] },
  },
  {
    info: {
      id: 'ovh',
      displayName: 'OVHcloud',
      dnsManagementUrl: (domain) => `https://www.ovh.com/manager/#/web/domain/${domain}/zone`,
      supportsDomainConnect: false,
    },
    rule: { suffixes: ['ovh.net'] },
  },
  {
    info: {
      id: 'gandi',
      displayName: 'Gandi',
      dnsManagementUrl: (domain) => `https://admin.gandi.net/domain/${domain}`,
      supportsDomainConnect: false,
    },
    rule: { suffixes: ['gandi.net'] },
  },
  {
    info: {
      // ns-cloud-*.googledomains.com serves both Cloud DNS zones and legacy Google Domains
      // parking, so the label stays generic.
      id: 'google-cloud-dns',
      displayName: 'Google Cloud DNS',
      dnsManagementUrl: () => 'https://console.cloud.google.com/net-services/dns/zones',
      supportsDomainConnect: false,
    },
    rule: { suffixes: ['googledomains.com'], infixes: ['ndsr'] },
  },
];

function matchesRule(host: string, rule: NsMatchRule): boolean {
  const bySuffix = (rule.suffixes ?? []).some((s) => host === s || host.endsWith(`.${s}`));
  const byInfix = (rule.infixes ?? []).some((i) => host.includes(i));
  return bySuffix || byInfix;
}

/**
 * Classify a domain's NS hosts into a provider. Each host votes for the first table entry it
 * matches; the provider with the most votes wins, ties break by table order, and a set matching
 * nothing yields null.
 */
export function detectProviderFromNs(nsHosts: string[]): DnsProviderInfo | null {
  const votes = new Map<string, number>();
  for (const raw of nsHosts) {
    const host = normalizeName(raw);
    const match = PROVIDERS.find(({ rule }) => matchesRule(host, rule));
    if (match) votes.set(match.info.id, (votes.get(match.info.id) ?? 0) + 1);
  }

  let best: DnsProviderInfo | null = null;
  let bestVotes = 0;
  for (const { info } of PROVIDERS) {
    const count = votes.get(info.id) ?? 0;
    if (count > bestVotes) {
      best = info;
      bestVotes = count;
    }
  }
  return best;
}
