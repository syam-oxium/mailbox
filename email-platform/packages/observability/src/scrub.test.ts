import { describe, it, expect } from 'vitest';
import {
  EMAIL_PLACEHOLDER,
  SECRET_PLACEHOLDER,
  isSecretKey,
  scrubEvent,
  scrubText,
  scrubUrl,
  scrubValue,
} from './scrub';

describe('observability/scrub — text', () => {
  it('redacts email addresses anywhere in a message', () => {
    expect(scrubText('failed to file mail for alice@acme.com (bounced)')).toBe(
      `failed to file mail for ${EMAIL_PLACEHOLDER} (bounced)`,
    );
  });

  it('redacts the VALUE of a credential-named assignment, keeping the key', () => {
    expect(scrubText('request failed: inbound_secret=hunter2 status=500')).toContain(
      `inbound_secret=${SECRET_PLACEHOLDER}`,
    );
    expect(scrubText('request failed: inbound_secret=hunter2 status=500')).toContain('status=500');
  });

  it('redacts Authorization scheme values', () => {
    expect(scrubText('Authorization: Bearer abcdefghijklmnop')).toContain(
      `Bearer ${SECRET_PLACEHOLDER}`,
    );
  });

  it('redacts long opaque blobs (JWTs and hex keys)', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl';
    expect(scrubText(`ticket ${jwt} rejected`)).toBe(`ticket ${SECRET_PLACEHOLDER} rejected`);
    expect(scrubText(`key ${'a1b2c3d4'.repeat(6)}`)).toBe(`key ${SECRET_PLACEHOLDER}`);
  });

  it('truncates anything long enough to be a mail body', () => {
    const scrubbed = scrubText('x'.repeat(10_000));
    expect(scrubbed.length).toBeLessThan(2_100);
    expect(scrubbed.endsWith('[truncated]')).toBe(true);
  });

  it('leaves ordinary diagnostic text alone', () => {
    expect(scrubText('ENOENT: no such file or directory, open /data/mailboxes')).toBe(
      'ENOENT: no such file or directory, open /data/mailboxes',
    );
  });
});

describe('observability/scrub — structures', () => {
  it('drops values under credential-named keys without inspecting them', () => {
    expect(isSecretKey('x-inbound-secret')).toBe(true);
    expect(isSecretKey('apiKey')).toBe(true);
    expect(isSecretKey('subject')).toBe(false);
    expect(scrubValue({ password: 'p', count: 3 })).toEqual({
      password: SECRET_PLACEHOLDER,
      count: 3,
    });
  });

  it('drops authorization/cookie headers entirely', () => {
    expect(scrubValue({ Cookie: 'a=b', 'content-type': 'application/json' })).toEqual({
      'content-type': 'application/json',
    });
  });

  it('recurses into arrays and nested objects', () => {
    expect(scrubValue({ to: ['a@b.com', 'c@d.com'], meta: { from: 'e@f.com' } })).toEqual({
      to: [EMAIL_PLACEHOLDER, EMAIL_PLACEHOLDER],
      meta: { from: EMAIL_PLACEHOLDER },
    });
  });

  it('stops descending at the depth limit instead of recursing forever', () => {
    let deep: Record<string, unknown> = { end: 'a@b.com' };
    for (let i = 0; i < 20; i += 1) deep = { nested: deep };
    expect(JSON.stringify(scrubValue(deep))).toContain('depth-limit');
  });

  it('keeps a URL path but replaces every query VALUE', () => {
    expect(scrubUrl('/huddle/ws?token=abc&kind=dm')).toBe(
      `/huddle/ws?token=${SECRET_PLACEHOLDER}&kind=${SECRET_PLACEHOLDER}`,
    );
    expect(scrubUrl('/api/inbound')).toBe('/api/inbound');
  });
});

describe('observability/scrub — events', () => {
  it('redacts exception values, breadcrumbs, extra and request', () => {
    const scrubbed = scrubEvent({
      message: 'delivery to bob@acme.com failed',
      exception: { values: [{ type: 'Error', value: 'no mailbox for bob@acme.com' }] },
      breadcrumbs: [{ message: 'POST /api/inbound for carol@acme.com', data: { token: 'abc' } }],
      request: {
        url: 'https://mail.example.com/api/inbound?secret=s',
        query_string: 'secret=s',
        headers: { cookie: 'session=1' },
        data: '<the entire mail body>',
      },
      extra: { recipient: 'dave@acme.com' },
    });

    expect(scrubbed.message).toBe(`delivery to ${EMAIL_PLACEHOLDER} failed`);
    expect(scrubbed.exception?.values?.[0]?.value).toBe(`no mailbox for ${EMAIL_PLACEHOLDER}`);
    expect(scrubbed.breadcrumbs?.[0]?.message).toContain(EMAIL_PLACEHOLDER);
    expect(scrubbed.breadcrumbs?.[0]?.data).toEqual({ token: SECRET_PLACEHOLDER });
    expect(scrubbed.request?.headers).toBeUndefined();
    // The request BODY is mail content: it must not survive in any form.
    expect(scrubbed.request?.data).toBeUndefined();
    expect(String(scrubbed.request?.url)).not.toContain('secret=s');
    expect(scrubbed.extra).toEqual({ recipient: EMAIL_PLACEHOLDER });
  });

  it('reduces user to an opaque id and never an address', () => {
    expect(
      scrubEvent({ user: { id: 'abc123', email: 'x@y.com', ip_address: '1.2.3.4' } }).user,
    ).toEqual({ id: 'abc123' });
    expect(scrubEvent({ user: { email: 'x@y.com' } }).user).toBeNull();
  });

  it('leaves an event with nothing sensitive structurally intact', () => {
    const event = { message: 'worker pool exhausted', tags: { service: 'huddle-sfu' } };
    expect(scrubEvent(event)).toEqual(event);
  });
});
