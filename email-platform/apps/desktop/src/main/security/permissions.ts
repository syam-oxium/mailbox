import type { Session } from 'electron';

/**
 * Which browser permissions the loaded page may use.
 *
 * Electron denies nothing by default — an unguarded window grants every permission the page asks
 * for. That is unacceptable when an email body can host arbitrary (sanitized, but still remote)
 * content, so this is an explicit allow-list scoped to the configured server origin.
 *
 * The allowed set is exactly what the product needs: `media` for huddle audio/video, `notifications`
 * for the CAP-NTF stream, `clipboard-sanitized-write` for copy buttons, and `fullscreen` for a
 * maximised call. Geolocation, USB, serial, MIDI and the rest stay denied.
 */
const ALLOWED = new Set([
  'media',
  'mediaKeySystem',
  'notifications',
  'clipboard-sanitized-write',
  'fullscreen',
  'display-capture',
]);

function isServerOrigin(url: string, serverOrigin: string): boolean {
  try {
    return new URL(url).origin === new URL(serverOrigin).origin;
  } catch {
    return false;
  }
}

/**
 * Install the permission handlers on a session.
 *
 * Both the async request handler (a prompt the page triggers) and the synchronous check handler
 * (what `navigator.permissions.query` and autoplay policy consult) must agree — a page that is told
 * "granted" by one and denied by the other produces a call that silently has no audio.
 */
export function applyPermissionPolicy(session: Session, getServerOrigin: () => string): void {
  session.setPermissionRequestHandler((contents, permission, callback, details) => {
    const origin = details.requestingUrl || contents?.getURL() || '';
    callback(ALLOWED.has(permission) && isServerOrigin(origin, getServerOrigin()));
  });

  session.setPermissionCheckHandler(
    (_contents, permission, requestingOrigin) =>
      ALLOWED.has(permission) && isServerOrigin(requestingOrigin, getServerOrigin()),
  );

  // Chromium asks separately before exposing device LABELS (mic/camera names). The huddle device
  // picker is unusable without them, and they are only readable by the origin we already trust.
  session.setDevicePermissionHandler((details) =>
    isServerOrigin(details.origin, getServerOrigin()),
  );
}
