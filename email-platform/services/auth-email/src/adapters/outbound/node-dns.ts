import { resolveTxt } from 'node:dns/promises';
import type { DnsPort } from '../../ports/outbound/dns';

/**
 * Real TXT resolver over the system's DNS (the adapter swap Doc-1 §11.1 anticipated). TXT records
 * arrive chunked (255-byte strings); each record's chunks are joined so SPF/DKIM/DMARC values parse
 * whole. EVERY failure — NXDOMAIN, no data, timeout, servfail — resolves to `undefined` ("no
 * record"), which the evaluators treat as `none`: inbound auth fails OPEN to unauthenticated
 * (banner) rather than inventing a pass or a fail from an infrastructure error.
 */
export class NodeDns implements DnsPort {
  async txt(name: string): Promise<string[] | undefined> {
    try {
      const records = await resolveTxt(name);
      if (records.length === 0) return undefined;
      return records.map((chunks) => chunks.join(''));
    } catch {
      return undefined;
    }
  }
}
