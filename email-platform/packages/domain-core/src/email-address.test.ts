import { describe, it, expect } from 'vitest';
import { EmailAddress } from './email-address';
import { DomainName } from './domain-name';
import { isOk, isErr } from './result';

describe('EmailAddress', () => {
  it('parses a valid address and normalizes the domain case', () => {
    const r = EmailAddress.parse('Support@Acme.COM');
    expect(isOk(r)).toBe(true);
    if (isOk(r)) {
      expect(r.value.localPart).toBe('Support');
      expect(r.value.domain.value).toBe('acme.com');
      expect(r.value.toString()).toBe('Support@acme.com');
    }
  });

  it('rejects header-injection attempts (CR/LF)', () => {
    const r = EmailAddress.parse('a@acme.com\r\nBcc: victim@evil.com');
    expect(isErr(r)).toBe(true);
  });

  it('rejects addresses without a domain', () => {
    expect(isErr(EmailAddress.parse('nobody@'))).toBe(true);
    expect(isErr(EmailAddress.parse('@acme.com'))).toBe(true);
  });
});

describe('DomainName', () => {
  it('requires at least two labels', () => {
    expect(isErr(DomainName.parse('localhost'))).toBe(true);
    expect(isOk(DomainName.parse('mail.acme.com'))).toBe(true);
  });
});
