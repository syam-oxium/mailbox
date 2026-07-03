import { promises as dns } from 'node:dns';
import type { DnsVerifierPort } from '../../ports/outbound/repositories';

type ResolveTxt = (name: string) => Promise<string[][]>;
type ResolveMx = (name: string) => Promise<Array<{ exchange: string; priority: number }>>;

/**
 * Real DNS adapter (SYS-FND-001 / SYS-IDN): performs authoritative TXT and MX lookups against the
 * public DNS system instead of a fake in-memory zone. Every lookup failure (NXDOMAIN / no records /
 * network error) resolves to an empty result — the record simply stays unverified.
 */
export class NodeDnsVerifier implements DnsVerifierPort {
  constructor(
    private readonly resolveTxt: ResolveTxt = dns.resolveTxt,
    private readonly resolveMx: ResolveMx = dns.resolveMx,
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
