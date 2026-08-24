import { net } from 'electron';
import { KNOWN_SERVERS, normalizeServerUrl } from '../../shared/config';

/**
 * Picking which Threadbox deployment a fresh install should talk to.
 *
 * The product domain and the deployment it replaces can both be live (or neither), so rather than
 * hard-coding one and shipping a broken first run, the app probes the candidates in order and keeps
 * the first that answers. The choice is then persisted, so this runs once — later launches go
 * straight to the saved server.
 *
 * Uses Electron's `net` module rather than `fetch` so the request follows the app's proxy settings
 * and system certificate store, which is what a corporate install will need.
 */

const PROBE_TIMEOUT_MS = 6_000;

/** Whether `origin` answers an HTTP request at all (any status — a 401/307 still means "alive"). */
export function probeServer(origin: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (reachable: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(reachable);
    };

    const timer = setTimeout(() => {
      try {
        request.abort();
      } catch {
        // Already finished.
      }
      finish(false);
    }, timeoutMs);

    const request = net.request({ method: 'HEAD', url: `${origin}/`, redirect: 'manual' });
    request.on('response', () => finish(true));
    // `redirect: 'manual'` reports a 3xx as an ERROR rather than a response, and the webmail root
    // redirects (to /login or /mail/Inbox) for every request. Treating the redirect itself as proof
    // of life is what makes the probe agree with a browser — following it would be wrong, because a
    // redirect can point at a different host entirely.
    request.on('redirect', () => finish(true));
    request.on('error', () => finish(false));
    try {
      request.end();
    } catch {
      finish(false);
    }
  });
}

/**
 * Resolve the server to load: an explicit override wins, otherwise the first reachable known
 * deployment, otherwise the first candidate so the window still opens (and shows the error page
 * with a "change server" field).
 */
export async function resolveInitialServer(override?: string): Promise<string> {
  const explicit = override ? normalizeServerUrl(override) : null;
  if (explicit) return explicit;

  for (const candidate of KNOWN_SERVERS) {
    if (await probeServer(candidate)) return candidate;
  }
  return KNOWN_SERVERS[0] as string;
}
