import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { registerServiceWorker } from '@app/components/pwa-register';

describe('PWA manifest + service worker (UI-RWD-003)', () => {
  it('ships a valid installable web app manifest', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(__dirname, '../public/manifest.webmanifest'), 'utf8'),
    );
    expect(manifest.name).toBeTruthy();
    expect(manifest.start_url).toBe('/mail/Inbox');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
    expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
  });

  it('registers the service worker when supported', async () => {
    const register = vi.fn().mockResolvedValue({});
    await registerServiceWorker({ serviceWorker: { register } } as unknown as Navigator);
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('no-ops gracefully when service workers are unsupported', () => {
    expect(registerServiceWorker({} as unknown as Navigator)).toBeUndefined();
  });
});

/**
 * These guard a production bug, not a style preference.
 *
 * The worker used to precache `/mail/Inbox`. Logged out that route 307s to `/login`, and
 * `cache.addAll` follows the redirect and stores the LOGIN page under the `/mail/Inbox` key. Serving
 * it back as the offline fallback gave Next's router an RSC payload for one route while the URL said
 * another, hydration threw, and the user got "Application error: a client-side exception has
 * occurred" at random. Logged in, the same line cached that person's inbox where a later visitor
 * could be served it.
 */
describe('service worker caching rules (UI-RWD-003)', () => {
  const sw = readFileSync(resolve(__dirname, '../public/sw.js'), 'utf8');
  // Assertions below are about CODE. The comments in sw.js deliberately name the route that caused
  // the bug, and a naive substring check would fail on the explanation of the very thing it guards.
  const code = sw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const precached = [...code.matchAll(/const PRECACHE = \[([^\]]*)\]/g)]
    .flatMap((m) => [...m[1].matchAll(/'([^']+)'|OFFLINE_URL/g)])
    .map((m) => m[1] ?? '/offline.html');

  it('precaches nothing that lives behind authentication', () => {
    // Any /mail/* route is personalized AND redirects when signed out — both make it uncacheable.
    for (const url of precached) {
      expect(url.startsWith('/mail'), `precached an authenticated route: ${url}`).toBe(false);
    }
    expect(code).not.toContain('/mail/Inbox');
  });

  it('falls back to a static, route-neutral page rather than an app route', () => {
    expect(precached).toContain('/offline.html');
    const offline = readFileSync(resolve(__dirname, '../public/offline.html'), 'utf8');
    // No build-hashed chunk references: a cached document that pulls JS from a past deploy breaks
    // the moment those files are replaced.
    expect(offline).not.toContain('/_next/');
  });

  it('uses a cache name that was bumped away from the poisoned one', () => {
    // `install` only re-runs when this file changes, so a stale cache can only be dropped by
    // renaming it. v1 is the version that holds the bad /mail/Inbox entry on existing installs.
    const name = code.match(/const CACHE = '([^']+)'/)?.[1];
    expect(name).toBeTruthy();
    expect(name).not.toBe('webmail-shell-v1');
  });

  it('deletes every cache except the current one on activate', () => {
    // This is what evicts the poisoned v1 cache from browsers that already have it.
    expect(code).toMatch(
      /keys\.filter\(\(k\) => k !== CACHE\)\.map\(\(k\) => caches\.delete\(k\)\)/,
    );
  });

  it('activates even when precaching fails, so the poisoned cache is always evicted', () => {
    // `addAll` rejects atomically. Without a catch, one unreachable precache entry means the worker
    // never activates — and the browsers still holding the bad v1 cache are precisely the ones that
    // would never get rid of it.
    expect(code).toMatch(/addAll\(PRECACHE\)[\s\S]*?\.catch\(/);
  });

  it('only intercepts navigations, leaving hashed static assets to the HTTP cache', () => {
    expect(code).toContain("request.mode !== 'navigate'");
  });
});
