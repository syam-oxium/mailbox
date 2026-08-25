/* Service worker (Doc-2 UI-RWD-003): installability + an offline shell.
 *
 * Two rules this file exists to enforce. Both were learned from a production bug where users saw
 * "Application error: a client-side exception has occurred" at random.
 *
 * 1. NEVER precache an application route. Every route worth caching is behind auth, and that cuts
 *    both ways. Logged OUT, `/mail/Inbox` answers 307 → `/login`, and `cache.addAll` follows the
 *    redirect and stores the LOGIN page's HTML under the `/mail/Inbox` key; serving that back later
 *    hands Next's router an RSC payload for one route while the address bar says another, so
 *    hydration throws and the whole app is replaced by the global error boundary. Logged IN it is
 *    worse: the cache holds that person's inbox and would be served to whoever opens the browser
 *    next, after logout included.
 *
 *    So the only cached document is `offline.html` — a static, route-neutral, script-free page that
 *    is nobody's data and claims to be no particular route.
 *
 * 2. Never pin a cache that cannot be invalidated. `install` only re-runs when THIS FILE's bytes
 *    change, so a fixed cache name keeps whatever it captured forever — including HTML referencing
 *    build-hashed chunk URLs that the next deploy deletes, which produces the same crash by a
 *    different path. Bump CACHE whenever the precache list changes.
 *
 * Everything else is deliberately NOT intercepted. Next.js already serves `/_next/static/*` with
 * immutable cache headers, so the browser's own HTTP cache handles it correctly and a second,
 * hand-rolled cache layer can only get it wrong.
 */

const CACHE = 'webmail-shell-v2';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      // Precaching must NEVER block activation. `addAll` rejects atomically if any entry fails, and
      // a worker that fails to install never activates — which would leave the poisoned v1 cache
      // from the previous version in place forever, on exactly the machines that need it removed.
      // Losing the offline page is a small degradation; the fetch handler already copes.
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only documents are handled. A navigation is the one case where the network failing leaves the
  // user staring at the browser's own error page, which is what the offline shell is for.
  if (request.method !== 'GET' || request.mode !== 'navigate') return;

  event.respondWith(
    fetch(request).catch(() =>
      caches
        .match(OFFLINE_URL)
        .then(
          (cached) =>
            cached ??
            new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }),
        ),
    ),
  );
});
