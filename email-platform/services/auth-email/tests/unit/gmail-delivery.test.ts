import { describe, it, expect } from 'vitest';
import { AuthVerifier } from '../../src/application/auth-verifier';
import type { DnsPort } from '../../src/ports/outbound/dns';

/**
 * Regression for the production incident where NO Gmail message could be delivered.
 *
 * Two bugs had to line up: `evaluateSpf` skipped the `redirect=` modifier, and the verifier's DNS
 * prefetch only followed `include:`. Fixing either alone leaves the other broken — the evaluator
 * would follow a redirect whose target was never fetched (permerror), or prefetch a target the
 * evaluator never consults. So this exercises the REAL verifier over Gmail's actual records rather
 * than the pure function in isolation.
 */
const RECORDS: Record<string, string[]> = {
  'gmail.com': ['v=spf1 redirect=_spf.google.com'],
  '_spf.google.com': ['v=spf1 include:_netblocks.google.com include:_netblocks2.google.com ~all'],
  '_netblocks.google.com': ['v=spf1 ip4:209.85.128.0/17 ip4:64.233.160.0/19 ~all'],
  '_netblocks2.google.com': ['v=spf1 ip4:172.217.0.0/19 ~all'],
  '_dmarc.gmail.com': ['v=DMARC1; p=none; sp=quarantine; rua=mailto:x@google.com'],
};

const dns: DnsPort = {
  txt: async (name: string) => RECORDS[name.toLowerCase()],
};

const message = {
  senderIp: '209.85.219.53', // the Google relay that delivered the real message
  mailFromDomain: 'gmail.com',
  fromDomain: 'gmail.com',
  headers: { from: 'Syam <syamrajuvayalil@gmail.com>', subject: 'test email' },
  body: 'test email',
};

describe('Gmail deliverability (regression: everything was quarantined)', () => {
  it('passes SPF by following gmail.com’s redirect through the netblock chain', async () => {
    const result = await new AuthVerifier(dns).verify(message);
    expect(result.verdict.spf).toBe('pass');
  });

  it('passes DMARC on the SPF-aligned pass, so the message is deliverable', async () => {
    const result = await new AuthVerifier(dns).verify(message);
    expect(result.verdict.dmarc).toBe('pass');
    // The whole point: not withheld. Before the fix this was 'quarantine'.
    expect(result.disposition).toBe('deliver');
  });

  it('still fails a sender outside every Google netblock', async () => {
    const spoof = { ...message, senderIp: '198.51.100.7' };
    const result = await new AuthVerifier(dns).verify(spoof);
    expect(result.verdict.spf).not.toBe('pass');
    expect(result.verdict.dmarc).toBe('fail');
  });
});
