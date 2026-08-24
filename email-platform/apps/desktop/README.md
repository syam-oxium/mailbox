# Threadbox Desktop (Windows & macOS)

A native desktop client for Threadbox. It is an **Electron shell around the deployed web app**, not
a second implementation of it — the window loads `https://threadbox.space` and adds the things a
browser tab cannot do: OS notifications and an unread badge, `mailto:` handling, a screen-share
picker for huddles, downloads that land in Downloads, background running, and auto-update.

That choice is deliberate. The product is a server-rendered Next.js app whose mail, chat, huddle,
drive, calendar and document features live on the server; a re-implemented native client would be a
second, permanently lagging copy of all of it. Wrapping the real app means the desktop build is
feature-complete on day one and stays that way with no porting work.

## Quick start

```bash
pnpm install
```

```bash
pnpm --filter @email-platform/desktop dev
```

Point it somewhere other than production while developing:

```bash
THREADBOX_SERVER_URL=http://localhost:3000 pnpm --filter @email-platform/desktop dev
```

## Building installers

Each installer must be built on its own OS — an NSIS installer needs Windows, and a signed,
notarizable DMG needs macOS. The `desktop-release` GitHub workflow does both on matrix runners; run
these locally only for a smoke test.

```bash
pnpm --filter @email-platform/desktop package:mac
```

```bash
pnpm --filter @email-platform/desktop package:win
```

Output lands in `apps/desktop/release/`:

| Platform | Artifacts |
| --- | --- |
| macOS | `Threadbox-<version>-universal.dmg`, `.zip` (arm64 + x64 in one binary) |
| Windows | `Threadbox-Setup-<version>-<arch>.exe` (per-user NSIS, x64 + arm64), `Threadbox-<version>-portable.exe` |

## Which server does it talk to?

1. `THREADBOX_SERVER_URL`, if set, always wins.
2. Otherwise, a **fresh install** probes the known deployments in `src/shared/config.ts`
   (`threadbox.space`, then `threadmail.space`) and keeps the first that answers.
3. An **existing install** keeps whatever the user last connected to, even if it is currently down.
   Silently moving somebody to a different mail server is never the helpful behaviour; the offline
   screen offers a "Server address" field instead.

The choice is stored in `settings.json` under the app's user-data directory
(`~/Library/Application Support/Threadbox` on macOS, `%APPDATA%\Threadbox` on Windows).

## What the shell adds

| Capability | Where | Notes |
| --- | --- | --- |
| OS notifications | the web app's existing CAP-NTF code | Chromium maps `new Notification(...)` to a native banner; the shell pre-grants the permission for the configured origin only. |
| Unread badge | `src/main/notifications/` + `apps/webmail/components/desktop-bridge.tsx` | Dock badge on macOS, taskbar overlay on Windows. The count is the Inbox unread the layout already computes. |
| `mailto:` links | `src/main/deeplinks/` | Registered as a system mail handler; the link becomes `/mail/Inbox?compose=1&to=…`, which the mail shell opens as a prefilled composer. |
| `threadbox://` links | same | Resolved to a path and joined onto the configured origin — a crafted link cannot point the window at another host. |
| Screen sharing | `src/main/media/` | Chromium's own picker does not exist in Electron; without the custom one, "present" in a huddle hands the call a dead track. |
| Downloads | `src/main/downloads/` | Saved to Downloads (never overwriting) and revealed in Finder/Explorer, since there is no download bar. |
| Background running | `src/main/menu/tray.ts` | Closing the window keeps notifications arriving; the tray is the evidence the app is still there. |
| Auto-update | `src/main/updates/` | Opt-in, never silent — the user is asked before the app restarts. |

## Security posture

The loaded page holds a live mail session and, in a huddle, camera and microphone access. So:

- **Navigation is allow-listed.** Only the configured origin loads in-app; everything else
  (links in email, OAuth screens, redirects) goes to the user's real browser. See
  `src/shared/navigation-policy.ts` — it is pure and exhaustively unit-tested.
- **Context isolation is on, Node is off, and the Chromium sandbox is on** in both windows. The page
  gets exactly the functions in `src/preload/preload.ts` on `window.threadbox`, and nothing else.
  The sandbox is only possible because the preloads are bundled (`tools/bundle-preload.mjs`) — a
  sandboxed preload may not `require` a relative module, and would silently expose no bridge.
- **Permissions are allow-listed per origin.** Media, notifications, sanitized clipboard write and
  fullscreen — geolocation, USB, serial and MIDI stay denied.
- **`window.open` never opens a second Electron window**, which would inherit the preload bridge.
- **TLS verification is Chromium's**, unconditionally. Never make `setCertificateVerifyProc` pass
  `0` — that trusts any certificate, including one served by a man in the middle.

## Signing and notarization

Unsigned builds install fine for internal use but are blocked by Gatekeeper and SmartScreen on
public download. The release workflow signs when these repository secrets exist, and skips signing
(still producing usable artifacts) when they do not:

| Secret | Purpose |
| --- | --- |
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD` | base64 Developer ID `.p12` and its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | notarization |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | Windows code-signing certificate |

## Updates

`electron-builder.yml` points the updater at a **generic** feed
(`https://threadbox.space/downloads/desktop`) rather than GitHub Releases, because this repository
is private and the GitHub provider would need a token baked into every installed copy. Upload the
contents of `release/` — installers plus the `latest*.yml` manifests — to that URL to ship an
update. Until it serves a manifest, installed apps simply never find one; nothing breaks and nothing
is logged.

## Artwork

`build/*.svg` are the sources; the committed PNGs are generated from them. Re-run on a Mac after
changing the artwork and commit the result — Windows and CI never run this:

```bash
bash apps/desktop/tools/generate-icons.sh
```

## Layout

```
src/
  shared/      pure logic with no Electron imports — config, navigation policy, deep links, badge,
               the IPC contract. This is what the unit tests cover.
  main/        the Electron main process, one concern per directory
  preload/     the two context-isolated bridges (web app, screen picker)
  renderer/    local pages: the offline screen and the screen-share picker
tests/unit/    vitest over `shared/` and the pure parts of `main/`
```
