import { describe, it, expect } from 'vitest';
import { parseMessage, getHeader, assertSafeHeaderValue } from './headers';

describe('mail-parsing/headers', () => {
  it('parses headers and unfolds folded values', () => {
    const raw = 'Subject: hello\r\n world\r\nFrom: a@acme.com\r\n\r\nbody text';
    const msg = parseMessage(raw);
    expect(getHeader(msg, 'subject')).toBe('hello world');
    expect(getHeader(msg, 'From')).toBe('a@acme.com');
    expect(msg.body).toBe('body text');
  });

  it('rejects header injection', () => {
    expect(() => assertSafeHeaderValue('ok')).not.toThrow();
    expect(() => assertSafeHeaderValue('bad\r\nBcc: x@y.com')).toThrow();
  });
});
