import { describe, it, expect } from 'vitest';
import { AuthVerifier, InMemoryDns } from '@email-platform/auth-email';
import {
  createVerifierAuthenticate,
  verdictToAuthResults,
  normalizeSenderIp,
  UNVERIFIED,
} from '../../src/index';

const RAW = Buffer.from(
  [
    'From: Alice <alice@sender.example>',
    'To: me@acme.com',
    'Subject: Hello',
    'Message-ID: <m1@sender.example>',
    '',
    'Hi there',
  ].join('\r\n'),
);

describe('verifier-auth / verdict mapping', () => {
  it('keeps pass/fail/softfail and collapses neutral/temperror/permerror to none', () => {
    expect(
      verdictToAuthResults({ spf: 'pass', dkim: 'pass', dmarc: 'pass', aligned: true }),
    ).toEqual({ spf: 'pass', dkim: 'pass', dmarc: 'pass', arc: 'none' });
    expect(
      verdictToAuthResults({ spf: 'softfail', dkim: 'fail', dmarc: 'fail', aligned: false }),
    ).toEqual({ spf: 'softfail', dkim: 'fail', dmarc: 'fail', arc: 'none' });
    for (const spf of ['neutral', 'temperror', 'permerror'] as const) {
      expect(verdictToAuthResults({ spf, dkim: 'none', dmarc: 'none', aligned: false }).spf).toBe(
        'none',
      );
    }
  });

  it('normalizes IPv6-mapped IPv4 peers', () => {
    expect(normalizeSenderIp('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(normalizeSenderIp('203.0.113.9')).toBe('203.0.113.9');
    expect(normalizeSenderIp(undefined)).toBe('');
  });
});

describe('verifier-auth / degradation posture', () => {
  it('a throwing verifier degrades to UNVERIFIED (never a fabricated pass or fail)', async () => {
    const reasons: string[] = [];
    const authenticate = createVerifierAuthenticate(
      {
        verify: async () => {
          throw new Error('dns exploded');
        },
      },
      { onDegraded: (r) => reasons.push(r) },
    );
    expect(await authenticate(RAW, { remoteAddress: '203.0.113.9' })).toEqual(UNVERIFIED);
    expect(reasons).toEqual(['dns exploded']);
  });

  it('a hung verifier times out to UNVERIFIED', async () => {
    const authenticate = createVerifierAuthenticate(
      { verify: () => new Promise(() => undefined) },
      { timeoutMs: 20 },
    );
    expect(await authenticate(RAW, {})).toEqual(UNVERIFIED);
  });

  it('a message with no From domain degrades to UNVERIFIED', async () => {
    const authenticate = createVerifierAuthenticate({
      verify: async () => {
        throw new Error('should not be called');
      },
    });
    const raw = Buffer.from('Subject: no sender\r\n\r\nbody');
    expect(await authenticate(raw, {})).toEqual(UNVERIFIED);
  });
});

describe('verifier-auth / real AuthVerifier over an in-memory zone', () => {
  it('SPF-authorized aligned sender verifies as pass/pass-dmarc', async () => {
    const dns = new InMemoryDns()
      .set('sender.example', ['v=spf1 ip4:203.0.113.0/24 -all'])
      .set('_dmarc.sender.example', ['v=DMARC1; p=reject; rua=mailto:d@sender.example']);
    const authenticate = createVerifierAuthenticate(new AuthVerifier(dns));
    const result = await authenticate(RAW, {
      remoteAddress: '::ffff:203.0.113.9',
      mailFrom: 'alice@sender.example',
    });
    expect(result.spf).toBe('pass');
    expect(result.dmarc).toBe('pass');
  });

  it('a spoofed From (SPF fail, no DKIM, DMARC reject) maps to dmarc fail — the quarantine gate', async () => {
    const dns = new InMemoryDns()
      .set('sender.example', ['v=spf1 ip4:203.0.113.0/24 -all'])
      .set('_dmarc.sender.example', ['v=DMARC1; p=reject; rua=mailto:d@sender.example']);
    const authenticate = createVerifierAuthenticate(new AuthVerifier(dns));
    // Same From domain, but transmitted from an IP the SPF record does not authorize.
    const result = await authenticate(RAW, {
      remoteAddress: '198.51.100.7',
      mailFrom: 'alice@sender.example',
    });
    expect(result.spf).toBe('fail');
    expect(result.dmarc).toBe('fail');
  });
});
