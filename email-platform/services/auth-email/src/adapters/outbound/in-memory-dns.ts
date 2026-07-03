import type { DnsPort } from '../../ports/outbound/dns';

/** In-memory DNS zone for local dev & tests. Maps a name to its TXT record set. */
export class InMemoryDns implements DnsPort {
  private readonly zone = new Map<string, string[]>();

  set(name: string, txts: string[]): this {
    this.zone.set(name.toLowerCase(), txts);
    return this;
  }

  async txt(name: string): Promise<string[] | undefined> {
    return this.zone.get(name.toLowerCase());
  }
}
