'use client';

/**
 * Browser-side error reporting (CAP-OBS). Everything here is gated on `NEXT_PUBLIC_SENTRY_DSN`:
 * without it the module resolves to no-ops, the SDK chunk is never fetched, and the bundle a user
 * downloads is unchanged.
 *
 * The Sentry SDK is loaded through a DYNAMIC import on purpose. It is a ~30 KB chunk that has no
 * business sitting in the critical path of a mail client's first paint, and it is only ever needed
 * once something has already gone wrong.
 *
 * PII: the same redaction the server applies is applied here before anything leaves the browser —
 * a React error message routinely embeds the props that produced it, and in this app those props
 * are somebody's mail.
 */
import { scrubEvent, type ScrubbableEvent } from '@email-platform/observability/scrub';

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;

let ready: Promise<typeof import('@sentry/nextjs') | null> | null = null;

/** Load + initialise the browser SDK once. Resolves to null when reporting is switched off. */
function client(): Promise<typeof import('@sentry/nextjs') | null> {
  if (!DSN) return Promise.resolve(null);
  ready ??= import('@sentry/nextjs')
    .then((Sentry) => {
      Sentry.init({
        dsn: DSN,
        environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || 'production',
        release: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
        sendDefaultPii: false,
        maxBreadcrumbs: 30,
        // Tracing and session replay are deliberately off: replay would record the user's inbox.
        tracesSampleRate: 0,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
        integrations: [],
        ignoreErrors: [
          // Browser/extension noise that says nothing about this app.
          /ResizeObserver loop/,
          /Non-Error promise rejection captured/,
          /Failed to fetch|NetworkError|Load failed/,
          /AbortError/,
        ],
        // Cast through `unknown`: `scrubEvent` is deliberately structural (it works on Sentry's
        // browser, node and breadcrumb shapes alike) and does not model Sentry's nominal types.
        beforeSend: (event) =>
          scrubEvent(event as unknown as ScrubbableEvent) as unknown as typeof event,
        beforeBreadcrumb: (crumb) =>
          scrubEvent(crumb as unknown as ScrubbableEvent) as unknown as typeof crumb,
      });
      return Sentry;
    })
    .catch(() => null); // A blocked/failed SDK load must never break the page it is watching.
  return ready;
}

/** Report a client-side error. Safe to call unconditionally; a no-op when reporting is off. */
export function reportError(error: unknown, context: Record<string, unknown> = {}): void {
  void client().then((Sentry) => Sentry?.captureException(error, { extra: context }));
}

/** True when browser reporting is configured for this deployment. */
export const errorReportingEnabled = Boolean(DSN);
