import { promises as dns } from 'node:dns';
import type { DnsVerifierPort } from '../../ports/outbound/repositories';

type ResolveTxt = (name: string) => Promise<string[][]>;
type ResolveMx = (name: string) => Promise<Array<{ exchange: string; priority: number }>>;
type ResolveNs = (name: string) => Promise<string[]>;
type NodeResolver = InstanceType<typeof dns.Resolver>;

function makeResolver(servers: string[]): NodeResolver {
  const r = new dns.Resolver();
  if (servers.length) {
    try {
      r.setServers(servers);
    } catch {
      /* invalid server list — keep the system defaults */
    }
  }
  return r;
}

/** Recursive resolvers used only to DISCOVER a zone's authoritative nameservers (and as fallback). */
function recursiveServers(): string[] {
  const raw = process.env.DNS_RESOLVERS?.trim();
  return (raw ?? '1.1.1.1,8.8.8.8')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
const recursive = makeResolver(recursiveServers());

/**
 * Verification must reflect what the owner has published RIGHT NOW, not what a cached recursive
 * resolver last saw. Public resolvers (and Docker's embedded 127.0.0.11) cache records for up to their
 * TTL and — being anycast — different nodes hold different stale copies, so a freshly-fixed DKIM/SPF
 * record can read "mismatch" for an hour even though it is live at the registrar. We therefore query
 * the domain's OWN authoritative nameservers, which are the source of truth and never cache: walk the
 * labels (name → parent, not into the TLD) via a recursive resolver until NS records appear, resolve
 * those NS hostnames to IPs, and query them directly. Falls back to the recursive resolver if the
 * authoritative servers can't be found (record simply stays unverified rather than falsely verified).
 */
async function authoritativeServers(name: string): Promise<string[]> {
  const labels = name.replace(/\.$/, '').split('.').filter(Boolean);
  for (let i = 0; i <= labels.length - 2; i++) {
    const zone = labels.slice(i).join('.');
    let hosts: string[];
    try {
      hosts = await recursive.resolveNs(zone);
    } catch {
      continue; // no NS at this level (NODATA/NXDOMAIN) — try the parent zone
    }
    if (!hosts?.length) continue;
    const ips: string[] = [];
    for (const host of hosts.slice(0, 4)) {
      try {
        ips.push(...(await recursive.resolve4(host)));
      } catch {
        /* NS host without an A record — try the next one */
      }
    }
    if (ips.length) return ips;
  }
  return [];
}

async function authoritativeResolver(name: string): Promise<NodeResolver> {
  const ips = await authoritativeServers(name);
  return ips.length ? makeResolver(ips) : recursive;
}

/**
 * Real DNS adapter (SYS-FND-001 / SYS-IDN): grades records against the domain's AUTHORITATIVE DNS
 * (not a cached recursive resolver), so verification is immediate and never stuck on stale cache.
 * Every lookup failure (NXDOMAIN / no records / network error) resolves to an empty result — the
 * record simply stays unverified.
 */
export class NodeDnsVerifier implements DnsVerifierPort {
  constructor(
    private readonly resolveTxt: ResolveTxt = async (n) =>
      (await authoritativeResolver(n)).resolveTxt(n),
    private readonly resolveMx: ResolveMx = async (n) =>
      (await authoritativeResolver(n)).resolveMx(n),
    private readonly resolveNs: ResolveNs = (n) => recursive.resolveNs(n),
  ) {}

  async txtRecords(name: string): Promise<string[]> {
    let records: string[][];
    try {
      records = await this.resolveTxt(name);
    } catch {
      return [];
    }
    // DNS TXT records are chunked into <=255-byte strings that concatenate with no separator.
    return records.map((chunks) => chunks.join('').trim());
  }

  async mxRecords(name: string): Promise<Array<{ exchange: string; priority: number }>> {
    try {
      return await this.resolveMx(name);
    } catch {
      return [];
    }
  }

  async nsRecords(name: string): Promise<string[]> {
    try {
      return await this.resolveNs(name);
    } catch {
      return [];
    }
  }

  async hasTxtRecord(name: string, value: string): Promise<boolean> {
    const flattened = await this.txtRecords(name);
    const token = value.includes('=') ? value.slice(value.indexOf('=') + 1).trim() : value.trim();
    const expected = value.trim();
    return flattened.some((record) => record === expected || record === token);
  }
}

/**
 * Real DKIM keypair generator (node:crypto). Produces a 2048-bit RSA key; the public key is exported
 * as base64 SPKI DER (the exact `p=` value published in the DKIM TXT record) and the PKCS#8 PEM
 * private key is retained for outbound signing.
 */
import { generateKeyPairSync } from 'node:crypto';
import type { DkimKeyGeneratorPort, DkimKeyPair } from '../../ports/outbound/repositories';

export class NodeDkimKeyGenerator implements DkimKeyGeneratorPort {
  async generate(selector: string): Promise<DkimKeyPair> {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    // The DKIM `p=` value is the base64 of the SPKI DER — i.e. the PEM body with headers stripped.
    const base64 = publicKey
      .replace(/-----BEGIN PUBLIC KEY-----/, '')
      .replace(/-----END PUBLIC KEY-----/, '')
      .replace(/\s+/g, '');
    return { selector, publicKey: base64, privateKey };
  }
}
