import { describe, it, expect } from 'vitest';
import { threadHref } from '@app/lib/ui-helpers';

/**
 * Mirrors the thread page's `decodeThreadId`. The pair (encode in the href, decode in the page) is
 * what makes a notification click land on the right thread — this runtime hands route params to the
 * page STILL ENCODED, so encoding alone silently 404s every id that needed encoding.
 */
function decodeThreadId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * A threadId is a bare RFC 5322 Message-ID, so it can legally contain characters that are not safe
 * in a path segment. The route `/mail/thread/[id]` matches ONE segment (`[^/]+?`), so an unencoded
 * id containing `/` produced a 404 — the bug behind "tapped the notification, got 404".
 */

/** The route pattern Next generates for /mail/thread/[id] (verified against routes-manifest). */
const ROUTE = /^\/mail\/thread\/([^/]+?)(?:\/)?$/;

describe('threadHref', () => {
  it('keeps a slash-bearing Message-ID inside a single path segment', () => {
    const id = '20260824.ABC/def@mail.example.com';
    expect(`/mail/thread/${id}`).not.toMatch(ROUTE); // the old, broken form → 404
    expect(threadHref(id)).toMatch(ROUTE); // the fix
  });

  it('round-trips every id shape back to the exact stored threadId', () => {
    const ids = [
      'CAF=abc123+xyz@mail.gmail.com', // Gmail: = and +
      '20260824.ABC/def@mail.example.com', // slash — the 404 case
      'a%b@host.example', // stray percent would break decoding
      'id?q=1&x=2@host', // query characters would truncate the path
      'frag#ment@host', // fragment character would truncate the path
      'AM0PR06MB4157A1B2@AM0PR06MB4157.eurprd06.prod.outlook.com',
      'plain@example.com',
    ];
    for (const id of ids) {
      const href = threadHref(id);
      const match = ROUTE.exec(href);
      expect(match, `no route match for ${id}`).not.toBeNull();
      // Next decodes route params, so the handler sees the original id byte-for-byte.
      expect(decodeURIComponent(match![1]!)).toBe(id);
    }
  });

  it('leaves an already-safe id readable', () => {
    expect(threadHref('plain@example.com')).toBe('/mail/thread/plain%40example.com');
  });
});

describe('href/param round-trip (the actual 404 fix)', () => {
  const REAL_IDS = [
    '20260824.ABC/def@mail.example.com', // slash — 404'd as a raw path
    'CAF=abc123+xyz@mail.gmail.com',
    'AM0PR06MB4157A1B2@AM0PR06MB4157.eurprd06.prod.outlook.com',
    'id?q=1&x=2@host',
    'frag#ment@host',
    'plain@example.com',
  ];

  it('every id survives href -> route param -> decode back to the stored id', () => {
    for (const id of REAL_IDS) {
      const segment = /^\/mail\/thread\/([^/]+?)$/.exec(threadHref(id))?.[1];
      expect(segment, `id did not fit one path segment: ${id}`).toBeDefined();
      expect(decodeThreadId(segment!)).toBe(id);
    }
  });

  it('a legacy UNENCODED link still resolves (no regression for existing links)', () => {
    // Links already in the wild interpolate the id raw; decoding one is a no-op for safe ids.
    expect(decodeThreadId('CAF=abc123+xyz@mail.gmail.com')).toBe('CAF=abc123+xyz@mail.gmail.com');
    expect(decodeThreadId('plain@example.com')).toBe('plain@example.com');
  });

  it('an id holding a stray % falls back to the raw segment instead of throwing', () => {
    // decodeURIComponent('100%@host') throws URIError; the page must not 404 a real thread.
    expect(decodeThreadId('100%@host')).toBe('100%@host');
    // ...and when properly encoded it round-trips exactly.
    const seg = threadHref('100%@host').replace('/mail/thread/', '');
    expect(decodeThreadId(seg)).toBe('100%@host');
  });
});
