# apps/desktop — Threadbox desktop client (Windows & macOS)

The native desktop client. An **Electron shell around the deployed webmail**, not a second
implementation: the window loads the configured Threadbox origin and adds what a browser tab cannot
do. Everything in `apps/webmail` therefore reaches the desktop with no porting work.

Companion doc: [app-webmail.md](app-webmail.md) is the app being wrapped.

---

## 1. Source map

```
apps/desktop/
  electron-builder.yml            packaging: mac universal dmg/zip, win nsis+portable, protocols, publish feed
  build/                          PACKAGER RESOURCES (source, committed): brand SVGs, icon.png, mac entitlements
  resources/                      tray PNGs, copied into the app bundle
  tools/generate-icons.sh         macOS-only SVG→PNG rasterizer (QuickLook); output is committed
  tools/bundle-preload.mjs        esbuild-bundles the preloads so both windows can stay sandboxed
  tools/copy-assets.mjs           copies src/renderer/*.html into dist/ (tsc does not)
  src/
    shared/                       PURE — no electron imports, fully unit-tested
      branding.ts                 APP_NAME / APP_ID / APP_PROTOCOL / user-agent suffix
      config.ts                   DesktopConfig, KNOWN_SERVERS, parseConfig, normalizeServerUrl, withConfig
      navigation-policy.ts        decideNavigation / isSafeExternalUrl — the security boundary
      deep-links.ts               parseMailto, composeRoute, routeForDeepLink, resolveInApp
      badge.ts                    badgeLabel / badgeDescription / sanitizeCount
      ipc.ts                      channel names + ThreadboxBridge, the whole renderer-reachable surface
      global.d.ts                 `window.threadbox?` typing for the web app
    main/
      main.ts                     bootstrap order, single-instance lock, lifecycle
      config/config-store.ts      atomic settings file + isFirstRun
      config/server-probe.ts      net.request liveness probe, first-run server resolution
      windows/window-manager.ts   the single main window: load, error page, close-to-background
      windows/window-state.ts     saved geometry re-validated against connected displays
      security/harden.ts          navigation guards, openExternal, TLS
      security/permissions.ts     per-origin permission allow-list
      media/screen-share.ts       setDisplayMediaRequestHandler + desktopCapturer enumeration
      media/picker-window.ts      the "choose what to share" modal
      notifications/badge.ts      dock badge (macOS) / taskbar overlay (Windows)
      notifications/overlay-icon.ts  draws the Windows overlay PNG with an offscreen Chromium canvas
      downloads/downloads.ts      save path, collision suffixes, reveal-on-complete
      menu/app-menu.ts            application menu (roles + Go/module accelerators)
      menu/tray.ts                tray item — the evidence the app is still running
      deeplinks/protocol.ts       mailto:/threadbox:// on both platforms, incl. cold start
      updates/updater.ts          lazy, feed-gated electron-updater; never installs silently
      ipc/handlers.ts             every renderer-callable handler, arguments treated as hostile
    preload/preload.ts            the web app's bridge (contextBridge)
    preload/screen-picker-preload.ts  the picker's separate bridge
    renderer/error.html           offline / cannot-reach-server screen with a server field
    renderer/screen-picker.html   the share picker UI
  tests/unit/                     54 tests over shared/ + the pure parts of main/
```

Webmail side of the integration (2 files):

- `apps/webmail/lib/desktop.ts` — feature-detected `window.threadbox` access, `inboxUnread`.
- `apps/webmail/components/desktop-bridge.tsx` — pushes the unread count, consumes `?compose=1&to=…`.

---

## 2. Why a shell rather than a native client

The product's mail, chat, huddle, drive, calendar and document features are server-rendered by a
Next.js app whose UI is ~40k lines of React. A native re-implementation would be a permanently
lagging second copy of all of it, and huddles alone (mediasoup + WebRTC + the device picker) are a
project in themselves. Wrapping the deployed app makes the desktop build feature-complete on day
one; the shell's job is only the ~10 things a browser sandbox forbids.

The trade-off accepted: the desktop client requires the server to be reachable. There is no offline
mailbox. That matches the web app, which has no offline store either.

---

## 3. Server resolution

| Situation | Behaviour |
| --- | --- |
| `THREADBOX_SERVER_URL` set | Always wins. This is how a self-hosted or staging deployment is targeted without a rebuild. |
| Fresh install (`ConfigStore.isFirstRun`) | Probes `KNOWN_SERVERS` in order (`threadbox.space`, then `threadmail.space`) and keeps the first that answers. |
| Existing install | Keeps the stored server, even when it is down. The offline page offers a "Server address" field. |

The probe (`server-probe.ts`) issues a `HEAD /` with `redirect: 'manual'` and treats **both** a
response and a `redirect` event as alive. That redirect case is not incidental: the webmail root
307s to `/login` or `/mail/Inbox` for every request, so a probe that only accepted a response would
declare a healthy server dead. Following the redirect would be wrong the other way — it can point
at a different host.

---

## 4. Security boundary

Whatever loads in-app inherits the session cookie, the granted camera/microphone permissions and
the preload bridge. The rules, all enforced in code and covered by tests:

| Rule | Where | Failure it prevents |
| --- | --- | --- |
| Only the configured origin loads in-app | `navigation-policy.ts`, `harden.ts` | A link in an email loading a phishing page *inside* the authenticated shell. |
| Everything else goes to the OS browser | `openExternal`, re-checking the scheme | `shell.openExternal` launching an application via `file:`/custom scheme. |
| `window.open` always denied | `setWindowOpenHandler` | A popup inheriting the preload bridge. |
| Context isolation on, Node off, Chromium sandbox on, webview off | `window-manager.ts`, `picker-window.ts` | Renderer code reaching `require`. The sandbox requires the bundled preload (see below). |
| Permissions allow-listed per origin | `permissions.ts` | Electron's default of granting every permission asked for. |
| TLS is Chromium's verdict, unconditionally | `enforceCertificateValidation` | A "fix" that trusts any certificate. |
| Deep-link routes are paths, never URLs | `resolveInApp` | `threadbox://` pointing the window at another host. |
| IPC arguments re-validated in main | `ipc/handlers.ts` | An XSS in a rendered email driving the shell. |

**Why the preloads are bundled.** A sandboxed preload may only `require('electron')`; a relative
import of a shared module throws and the bridge silently never appears on `window` — the failure
mode is a page that looks fine and simply has no desktop integration. `tools/bundle-preload.mjs`
(esbuild) inlines the imports so both windows can keep `sandbox: true`. This was found by testing
the picker, which failed exactly that way before the change.

Note the split in `updateConfig`: only the boolean toggles are renderer-settable. `serverUrl` has
its own handler that normalizes **and probes** before accepting, and `bounds` is written only by the
window manager — so a page cannot silently repoint the shell or move the window.

---

## 5. OS integration details worth knowing

**Notifications.** No new code: Chromium maps the web app's existing `new Notification(...)`
(CAP-NTF) onto a native banner, and the permission is pre-granted for the configured origin. The
web app's click handler already focuses the window and routes to the event `href`, so a huddle
notification lands in the call.

**Unread badge.** macOS takes a string on the dock tile. Windows wants a raster overlay on the
taskbar button — and `nativeImage` cannot rasterize SVG. Rather than a native canvas dependency
(a per-architecture prebuild inside an already cross-compiled installer) or 99 pre-rendered PNGs,
`overlay-icon.ts` draws it with the Chromium already in the process: one hidden offscreen window,
`canvas.toDataURL('image/png')`, cached per label.

The count comes from the layout's existing per-folder unread totals via `DesktopBridge`. For it to
stay current while the window is idle, `NotificationRuntime` now calls `router.refresh()` on a
`mail.received` event — which also fixes the sidebar counts going stale in the browser.

**Screen sharing.** Electron has no built-in `getDisplayMedia` picker. Without
`setDisplayMediaRequestHandler`, the huddle "present" button appears to work and hands the call a
dead track. Windows requests `audio: 'loopback'` alongside video; macOS does not, because Chromium
cannot capture system audio there and asking fails the whole request rather than degrading.

**Deep links.** macOS delivers `open-url` to the running app; Windows re-launches the exe with the
URL in `argv`, which the single-instance lock forwards. Both funnel into one `onRoute`, and a link
that arrives before the window exists is held and replayed.

---

## 6. Persistence

One file, `settings.json`, in the app's user-data directory
(`~/Library/Application Support/Threadbox`, `%APPDATA%\Threadbox`). Written atomically (temp file +
rename) because it is saved on every window move and on quit, and a torn write would reset the
user's server address. Reads never throw: a missing or corrupt file yields defaults per field.

`main.ts` pins the user-data path explicitly rather than relying on `app.setName`, so a
`electron main.js` dev run and a packaged install share one directory — otherwise developers test
against a different profile than they ship.

---

## 7. Tests & invariants

`pnpm --filter @email-platform/desktop test:unit` — 54 tests, all over pure logic:

- **navigation-policy** — same-origin allowed; subdomain, different port and lookalike host all
  external; `file:`/`javascript:`/`data:`/`devtools:`/`blob:` blocked.
- **deep-links** — mailto parsing (encoded addresses, multiple recipients, header params), route
  building, and `resolveInApp` refusing to leave the configured origin.
- **config** — origin normalization, per-field fallback for a corrupt file, window-size clamping.
- **badge** — the 99+ cap, clearing rules, untrusted-count sanitisation.
- **downloads** — collision suffixes, multi-part extensions, the give-up bound.
- **window-state** — the unplugged-monitor case that otherwise strands a window off-screen.

The Electron-dependent code (window lifecycle, session policy, picker) is verified by building and
running the app; see §8.

---

## 8. Verified behaviour (2026-08-24)

Built and run on macOS 15 (arm64), against the live deployment:

- First run probed `threadbox.space` (no DNS yet), fell through to `threadmail.space`, persisted it.
- Window loaded `https://threadmail.space/login` and rendered the sign-in page.
- `window.threadbox` exposed exactly the 10 bridge members; `getAppInfo()` answered.
- `Notification.permission` was `granted` inside the shell, so CAP-NTF works unchanged.
- The user-agent carried the `Threadbox-Desktop/<version>` suffix.
- The offline page rendered with its retry and server-address controls.
- The screen-share picker listed both tabs, returned the selected source id, and resolved to `null`
  when the window was closed — so a cancelled share cannot leave a huddle waiting forever. A source
  named `<img src=x onerror=…>` rendered as literal text, confirming titles are not parsed as markup.
- The dock badge showed `7`, capped at `99+`, and cleared when disabled; the Windows overlay
  renderer produced a 32×32 PNG.
- `electron-builder --mac dmg` produced a 120 MB DMG; the bundle declared
  `space.threadbox.desktop`, both `threadbox` and `mailto` URL schemes, and the
  microphone/camera usage strings.

## 9. Risks & gaps

1. **`threadbox.space` does not resolve yet.** It is a confirmed rename of `threadmail.space`
   pointing at the same deployment, so the probe order stands: installs land on `threadmail.space`
   today and new installs prefer `threadbox.space` automatically once DNS is live. Existing installs
   keep their stored server by design and switch via the offline page's server field. The rest of
   the rename is inventoried in
   [docs/runbooks/threadbox-rebrand.md](../runbooks/threadbox-rebrand.md) — including the live
   wordmark, which currently reads "ThreatMail".
2. **Unsigned builds** — the accepted choice for now. Gatekeeper needs a right-click → Open on
   first launch and SmartScreen needs "More info" → "Run anyway"; both are documented in
   [apps/desktop/README.md](../../apps/desktop/README.md#installing-an-unsigned-build). The release
   workflow signs automatically once the certificate secrets exist.
3. **No update feed is served yet.** `electron-builder.yml` points at
   `https://threadbox.space/downloads/desktop`; until something is uploaded there, installed apps
   never find an update (silently, by design).
4. **Windows arm64 is built but untested** — no arm64 Windows machine was available.
5. **No offline mailbox.** The shell requires the server, exactly like the web app.
6. **Badge counts the Inbox only**, matching the sidebar. Other folders' unread is not summed.
