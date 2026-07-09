import { afterEach, describe, expect, it } from 'vitest';
import { externalOrigin, externalUrl } from '@app/lib/request-origin';

function req(headers: Record<string, string>, url = 'https://0.0.0.0:3000/api/x'): Request {
  return new Request(url, { headers });
}

describe('externalOrigin', () => {
  afterEach(() => {
    delete process.env.PUBLIC_ORIGIN;
  });

  it('prefers the PUBLIC_ORIGIN env (trailing slash stripped)', () => {
    process.env.PUBLIC_ORIGIN = 'https://threadmail.space/';
    expect(externalOrigin(req({ host: 'other.example' }))).toBe('https://threadmail.space');
  });

  it('uses X-Forwarded-Host + X-Forwarded-Proto from the reverse proxy', () => {
    const r = req({
      host: 'webmail:3000',
      'x-forwarded-host': 'threadmail.space',
      'x-forwarded-proto': 'https',
    });
    expect(externalOrigin(r)).toBe('https://threadmail.space');
  });

  it('takes only the first value of comma-joined forwarded headers', () => {
    const r = req({
      'x-forwarded-host': 'threadmail.space, internal.proxy',
      'x-forwarded-proto': 'https, http',
    });
    expect(externalOrigin(r)).toBe('https://threadmail.space');
  });

  it('falls back to the Host header for direct access (local dev)', () => {
    expect(externalOrigin(req({ host: 'localhost:3000' }))).toBe('http://localhost:3000');
  });

  it('falls back to the request URL origin when no headers exist', () => {
    expect(externalOrigin(new Request('https://0.0.0.0:3000/api/x'))).toBe('https://0.0.0.0:3000');
  });

  it('externalUrl builds an absolute URL at the external origin', () => {
    process.env.PUBLIC_ORIGIN = 'https://threadmail.space';
    expect(externalUrl(req({}), '/api/mail/connect/gmail/callback').toString()).toBe(
      'https://threadmail.space/api/mail/connect/gmail/callback',
    );
  });
});
