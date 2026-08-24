import { describe, expect, it } from 'vitest';
import {
  composeRoute,
  DEFAULT_ROUTE,
  parseMailto,
  resolveInApp,
  routeForDeepLink,
} from '../../src/shared/deep-links';

describe('parseMailto', () => {
  it('reads the recipient out of the opaque path', () => {
    expect(parseMailto('mailto:someone@example.com')).toEqual({ to: 'someone@example.com' });
  });

  it('keeps multiple recipients', () => {
    expect(parseMailto('mailto:a@example.com,b@example.com')?.to).toBe(
      'a@example.com,b@example.com',
    );
  });

  it('percent-decodes an encoded address', () => {
    expect(parseMailto('mailto:first%2Blabel%40example.com')?.to).toBe('first+label@example.com');
  });

  it('reads the header parameters', () => {
    expect(
      parseMailto('mailto:a@example.com?subject=Hi%20there&body=Line&cc=c@example.com'),
    ).toEqual({ to: 'a@example.com', subject: 'Hi there', body: 'Line', cc: 'c@example.com' });
  });

  it('merges a bare address with a ?to= parameter', () => {
    expect(parseMailto('mailto:a@example.com?to=b@example.com')?.to).toBe(
      'a@example.com,b@example.com',
    );
  });

  it('accepts an empty mailto (a plain "new message" link)', () => {
    expect(parseMailto('mailto:')).toEqual({});
  });

  it('rejects anything that is not a mailto', () => {
    expect(parseMailto('https://example.com')).toBeNull();
    expect(parseMailto('nonsense')).toBeNull();
  });
});

describe('composeRoute', () => {
  it('produces a route the mail shell can read on mount', () => {
    const route = composeRoute({ to: 'a@example.com', subject: 'Hi there' });
    const url = new URL(route, 'https://threadbox.space');
    expect(url.pathname).toBe(DEFAULT_ROUTE);
    expect(url.searchParams.get('compose')).toBe('1');
    expect(url.searchParams.get('to')).toBe('a@example.com');
    expect(url.searchParams.get('subject')).toBe('Hi there');
  });

  it('omits absent fields rather than sending empty ones', () => {
    const url = new URL(composeRoute({}), 'https://threadbox.space');
    expect(url.searchParams.get('compose')).toBe('1');
    expect(url.searchParams.has('to')).toBe(false);
  });
});

describe('routeForDeepLink', () => {
  it('turns a mailto into a compose route', () => {
    expect(routeForDeepLink('mailto:a@example.com')).toContain('compose=1');
  });

  it('maps the app scheme onto a path, both host and path-only forms', () => {
    expect(routeForDeepLink('threadbox://mail/chats')).toBe('/mail/chats');
    expect(routeForDeepLink('threadbox:///mail/chats')).toBe('/mail/chats');
  });

  it('keeps the query string of an app-scheme link', () => {
    expect(routeForDeepLink('threadbox://mail/chats?huddle=1')).toBe('/mail/chats?huddle=1');
  });

  it('falls back to the inbox for a bare scheme', () => {
    expect(routeForDeepLink('threadbox://')).toBe(DEFAULT_ROUTE);
  });

  it('ignores links it does not own, so a stray argv entry cannot navigate the app', () => {
    expect(routeForDeepLink('https://example.com/mail')).toBeNull();
    expect(routeForDeepLink('--enable-logging')).toBeNull();
    expect(routeForDeepLink('')).toBeNull();
  });
});

describe('resolveInApp', () => {
  const server = 'https://threadbox.space';

  it('joins a route onto the configured origin', () => {
    expect(resolveInApp(server, '/mail/Inbox')).toBe('https://threadbox.space/mail/Inbox');
  });

  it('refuses to leave the configured origin', () => {
    // A crafted `threadbox://` link must not be able to point the window at another host.
    expect(resolveInApp(server, 'https://evil.test/steal')).toBe(
      'https://threadbox.space/mail/Inbox',
    );
    expect(resolveInApp(server, '//evil.test/steal')).toBe('https://threadbox.space/mail/Inbox');
  });
});
