export * from './domain/spf';
export * from './domain/dkim';
export * from './domain/dmarc';
export * from './domain/policy-records';
export * from './application/auth-verifier';
export type { DnsPort } from './ports/outbound/dns';
export { InMemoryDns } from './adapters/outbound/in-memory-dns';
export { NodeDns } from './adapters/outbound/node-dns';

import { AuthVerifier } from './application/auth-verifier';
import { InMemoryDns } from './adapters/outbound/in-memory-dns';

export function createAuthEmail(dns: InMemoryDns = new InMemoryDns()): {
  verifier: AuthVerifier;
  dns: InMemoryDns;
} {
  return { verifier: new AuthVerifier(dns), dns };
}
