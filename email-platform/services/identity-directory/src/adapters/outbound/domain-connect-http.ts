import { promises as nodeDns } from 'node:dns';
import { Buffer } from 'node:buffer';
import { z } from 'zod';
import type { DnsVerifierPort } from '../../ports/outbound/repositories';
import type {
  DomainConnectSettings,
  DomainConnectSettingsPort,
} from '../../ports/outbound/domain-connect';

type LookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;
type FetchFn = typeof fetch;

/** RFC-1123 hostname with at least two labels and an alphabetic TLD — nothing else goes in a URL. */
const HOSTNAME_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
/** providerId / serviceId are hostname-ish tokens per the spec; anything else is rejected. */
const SAFE_ID_PATTERN = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i;
const MAX_RESPONSE_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 4_000;
const USER_AGENT = 'Mozilla/5.0 (compatible; Threadmail/1.0)';

const settingsSchema = z.object({
  providerId: z.string().min(1),
  providerName: z.string().optional(),
  urlSyncUX: z.string().url().optional(),
  urlAPI: z.string().url(),
  urlControlPanel: z.string().optional(),
});

function isPrivateIpv4(address: string): boolean {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
    return true; // unparseable ⇒ treat as forbidden
  }
  const [a, b] = octets;
  if (a === undefined || b === undefined) return true;
  return (
    a === 0 || // "this network"
    a === 10 || // RFC 1918
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64/10
    (a === 169 && b === 254) || // link-local
    (a === 172 && b >= 16 && b <= 31) || // RFC 1918
    (a === 192 && b === 168) // RFC 1918
  );
}

/** Reject loopback / link-local / private / v4-mapped addresses so DNS answers cannot pivot us inward. */
function isForbiddenAddress(address: string, family: number): boolean {
  if (family === 4) return isPrivateIpv4(address);
  const lower = address.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (/^fe[89ab]/.test(lower)) return true; // link-local fe80::/10
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique-local fc00::/7
  if (lower.startsWith('::ffff:')) return isPrivateIpv4(lower.slice('::ffff:'.length));
  return false;
}

/**
 * Real Domain Connect discovery adapter (SYS-FND-001). Per the spec, the provider is discovered by
 * resolving the TXT record at `_domainconnect.<domain>`; its value is the hostname of the
 * provider's Domain Connect API, and settings live at `https://<host>/v2/<domain>/settings`.
 *
 * Because the fetched hostname comes out of DNS the customer (or an attacker) controls, every
 * outbound request is SSRF-guarded: strict hostname syntax, https on port 443 only, the host must
 * resolve to public addresses, redirects are refused, responses are capped at 64KB and must be
 * JSON, and every failure — 403, 5xx, timeout, junk payload — degrades to null, never an error.
 */
export class HttpDomainConnectSettings implements DomainConnectSettingsPort {
  constructor(
    private readonly dns: DnsVerifierPort,
    private readonly fetchFn: FetchFn = fetch,
    private readonly lookup: LookupFn = async (hostname) => nodeDns.lookup(hostname, { all: true }),
  ) {}

  async fetchSettings(domain: string): Promise<DomainConnectSettings | null> {
    if (!HOSTNAME_PATTERN.test(domain)) return null;
    const txts = await this.dns.txtRecords(`_domainconnect.${domain}`);
    const apiHost =
      txts
        .map((value) => value.trim().toLowerCase().replace(/\.$/, ''))
        .find((value) => HOSTNAME_PATTERN.test(value)) ?? null;
    if (!apiHost) return null;
    if (!(await this.resolvesPublicly(apiHost))) return null;

    const body = await this.safeGetJson(`https://${apiHost}/v2/${domain}/settings`);
    if (body === null) return null;
    const parsed = settingsSchema.safeParse(body);
    return parsed.success ? parsed.data : null;
  }

  async checkTemplateSupport(
    urlAPI: string,
    providerId: string,
    serviceId: string,
  ): Promise<boolean> {
    const base = parseAllowedApiBase(urlAPI);
    if (!base) return false;
    if (!SAFE_ID_PATTERN.test(providerId) || !SAFE_ID_PATTERN.test(serviceId)) return false;
    if (!(await this.resolvesPublicly(base.hostname))) return false;
    const url = `${base.origin}/v2/domainTemplates/providers/${providerId}/services/${serviceId}`;
    const response = await this.safeGet(url);
    return response !== null && response.ok;
  }

  private async resolvesPublicly(hostname: string): Promise<boolean> {
    try {
      const addresses = await this.lookup(hostname);
      return (
        addresses.length > 0 && addresses.every((a) => !isForbiddenAddress(a.address, a.family))
      );
    } catch {
      return false;
    }
  }

  /** GET with timeout + no-redirect; any transport failure resolves to null instead of throwing. */
  private async safeGet(url: string): Promise<Response | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await this.fetchFn(url, {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        redirect: 'error', // a redirect could re-target a private host after our lookup check
        signal: controller.signal,
      });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async safeGetJson(url: string): Promise<unknown> {
    const response = await this.safeGet(url);
    if (response === null || !response.ok) return null; // 403 / 404 / 5xx ⇒ unknown, not an error
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) return null;
    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (declaredLength > MAX_RESPONSE_BYTES) return null;
    try {
      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) return null;
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }
}

/** Accept only https URLs on the default port with a syntactically sane public-style hostname. */
function parseAllowedApiBase(urlAPI: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(urlAPI);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.port !== '' && parsed.port !== '443') return null;
  if (!HOSTNAME_PATTERN.test(parsed.hostname)) return null;
  return parsed;
}
