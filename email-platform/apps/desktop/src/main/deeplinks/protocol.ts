import { app } from 'electron';
import path from 'node:path';
import { APP_PROTOCOL } from '../../shared/branding';
import { routeForDeepLink } from '../../shared/deep-links';

/**
 * OS-level link handling: `mailto:` and `threadbox://`.
 *
 * The two platforms deliver these completely differently. macOS sends an `open-url` event to the
 * already-running app. Windows re-launches the executable with the URL appended to `argv`, which
 * the single-instance lock then forwards to the first instance. Both paths funnel into one
 * `onRoute` callback so the rest of the app never has to care which happened.
 *
 * A link can also arrive before the window exists (cold start), so routes that arrive early are
 * held and replayed once the shell is ready.
 */

export interface ProtocolHandlerDeps {
  /** Called with an in-app route (path + query) whenever a deep link is opened. */
  onRoute: (route: string) => void;
}

/**
 * Register as a handler for the app's own scheme and for `mailto:`.
 *
 * In development the executable is Electron itself, so the registration has to name the entry
 * script explicitly or the OS would hand links to a bare Electron with no app to run.
 */
export function registerProtocols(): void {
  const schemes = [APP_PROTOCOL, 'mailto'];
  const isPackaged = app.isPackaged;
  for (const scheme of schemes) {
    if (isPackaged) {
      app.setAsDefaultProtocolClient(scheme);
    } else if (process.platform === 'win32') {
      app.setAsDefaultProtocolClient(scheme, process.execPath, [
        path.resolve(process.argv[1] ?? ''),
      ]);
    }
  }
}

/** Pull the first deep link out of a process argv (Windows cold start / second instance). */
export function routeFromArgv(argv: readonly string[]): string | null {
  for (const arg of argv) {
    if (!arg.includes(':')) continue;
    const route = routeForDeepLink(arg);
    if (route) return route;
  }
  return null;
}

/**
 * Wire both platforms' delivery mechanisms.
 *
 * Returns a function that replays any link received before the app was ready — call it once the
 * window can accept navigation.
 */
export function installProtocolHandling(deps: ProtocolHandlerDeps): () => void {
  let pending: string | null = routeFromArgv(process.argv.slice(1));
  let ready = false;

  const deliver = (route: string | null) => {
    if (!route) return;
    if (!ready) {
      pending = route;
      return;
    }
    deps.onRoute(route);
  };

  // macOS: delivered as an event, both cold and warm.
  app.on('open-url', (event, url) => {
    event.preventDefault();
    deliver(routeForDeepLink(url));
  });

  // Windows/Linux: the second instance's argv is forwarded here by the single-instance lock.
  app.on('second-instance', (_event, argv) => {
    deliver(routeFromArgv(argv));
  });

  return () => {
    ready = true;
    const route = pending;
    pending = null;
    if (route) deps.onRoute(route);
  };
}
