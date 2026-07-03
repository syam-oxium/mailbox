import { describe, it, expect } from 'vitest';
import { generateDkimKeyPair } from '@email-platform/crypto';
import { buildDkimSignature, verifyDkim } from '../../src/domain/dkim';
import { createAuthEmail } from '../../src/index';

const headers = {
  From: 'Alice <alice@acme.com>',
  To: 'bob@beta.com',
  Subject: 'Hello',
  Date: 'Mon, 29 Jun 2026 10:00:00 +0000',
};
const signedHeaders = ['From', 'To', 'Subject', 'Date'];
const body = 'Hi Bob,\r\nThis is a signed message.\r\n';

describe('auth-email / DKIM sign + verify (SYS-AUTH-002)', () => {
  it('round-trips a signature it produced', () => {
    const kp = generateDkimKeyPair(2048);
    const sig = buildDkimSignature({
      privateKeyPem: kp.privateKeyPem,
      selector: 'sel1',
      domain: 'acme.com',
      headers,
      signedHeaders,
      body,
    });
    const out = verifyDkim(sig, headers, body, kp.dnsPublicKey);
    expect(out.result).toBe('pass');
    expect(out.domain).toBe('acme.com');
  });

  it('fails verification when the body is tampered', () => {
    const kp = generateDkimKeyPair(2048);
    const sig = buildDkimSignature({
      privateKeyPem: kp.privateKeyPem,
      selector: 'sel1',
      domain: 'acme.com',
      headers,
      signedHeaders,
      body,
    });
    const out = verifyDkim(sig, headers, 'tampered body', kp.dnsPublicKey);
    expect(out.result).toBe('fail');
  });
});

describe('auth-email / full verifier (CAP-AUTH)', () => {
  it('produces an aligned DMARC pass for a properly signed, SPF-listed message', async () => {
    const kp = generateDkimKeyPair(2048);
    const { verifier, dns } = createAuthEmail();
    dns
      .set('acme.com', ['v=spf1 ip4:198.51.100.0/24 -all'])
      .set('sel1._domainkey.acme.com', [`v=DKIM1; k=rsa; p=${kp.dnsPublicKey}`])
      .set('_dmarc.acme.com', ['v=DMARC1; p=reject']);

    const sig = buildDkimSignature({
      privateKeyPem: kp.privateKeyPem,
      selector: 'sel1',
      domain: 'acme.com',
      headers,
      signedHeaders,
      body,
    });

    const result = await verifier.verify({
      senderIp: '198.51.100.10',
      mailFromDomain: 'acme.com',
      fromDomain: 'acme.com',
      headers,
      body,
      dkimSignature: sig,
    });

    expect(result.verdict.spf).toBe('pass');
    expect(result.verdict.dkim).toBe('pass');
    expect(result.verdict.dmarc).toBe('pass');
    expect(result.verdict.aligned).toBe(true);
    expect(result.disposition).toBe('deliver');
  });
});
