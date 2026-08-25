/**
 * Sentry wiring for the platform's server processes.
 *
 * SERVER-ONLY MODULE. It reads `process.env` and installs process-level handlers, so it must never
 * be pulled into a browser bundle. It is deliberately NOT re-exported from the package index —
 * import it by subpath (`@email-platform/observability/sentry`) from server code only. (Same rule as
 * the rest of the repo's client/server boundary: an index barrel that leaks `node:fs` breaks the
 * Next build.)
 *
 * Two entry points, because the platform runs two kinds of process:
 *  - Next.js apps (webmail, admin-console) own their SDK (`@sentry/nextjs`, which wraps the Node SDK
 *    and must not be installed twice). They call {@link sentryOptions}, init it themselves, and hand
 *    the result to {@link useSentry}.
 *  - Plain Node daemons (inbound SMTP, huddle-sfu gateway) call `initNodeSentry` from the sibling
 *    `sentry-node` module, which does the whole job.
 *
 * This file must stay runtime-agnostic: Next.js compiles `instrumentation.ts` for the EDGE runtime
 * as well as Node, and the edge bundle cannot resolve `node:*` at all. So no `node:crypto` here
 * either — the one helper that needed it lives in `sentry-node.ts`.
 *
 * `@sentry/node` is deliberately NOT referenced from this file, not even behind a dynamic import.
 * Next.js bundles `instrumentation.ts` with webpack, and webpack follows dynamic imports: a single
 * mention here pulls the Node SDK's OpenTelemetry instrumentation tree — `diagnostics_channel`,
 * `node:child_process`, `import-in-the-middle` — into a bundle that cannot resolve them, and the app
 * build fails outright. Hence the split.
 *
 * Everything is gated on `SENTRY_DSN`. With it unset — the default, and the state of every
 * environment that has not been given a DSN — every function here is an inert no-op and the process
 * behaves exactly as it did before. The crash guards in {@link installProcessGuards} are the one
 * exception: they are valuable with or without Sentry and install either way.
 */
import { rootLogger } from './logger';
import { scrubEvent, type ScrubbableEvent } from './scrub';

/** Errors that are normal client behaviour, not defects — never worth an alert. */
const IGNORED_ERROR_PATTERNS: readonly RegExp[] = [
  // A browser tab closing mid-response, an SSE client navigating away, a peer dropping a WebSocket.
  /\b(ECONNRESET|EPIPE|ERR_STREAM_PREMATURE_CLOSE|ABORT_ERR|AbortError)\b/,
  // Next.js control-flow "errors" thrown by redirect()/notFound().
  /NEXT_(REDIRECT|NOT_FOUND)/,
];

export interface SentryOptions {
  /** Which process this is — becomes the `service` tag on every event. */
  serviceName: string;
  /** Override the DSN lookup (defaults to `process.env.SENTRY_DSN`). */
  dsn?: string | undefined;
}

/** Whether error reporting is switched on for this process. */
export function sentryEnabled(dsn = process.env.SENTRY_DSN): boolean {
  return Boolean(dsn && dsn.trim());
}

/**
 * The `Sentry.init` options every process in the platform shares. Returned as a plain object rather
 * than applied, so a Next app can hand it to `@sentry/nextjs` and a daemon to `@sentry/node` without
 * either package having to know about the other.
 *
 * `tracesSampleRate: 0` is deliberate — the platform's tracing story is OpenTelemetry (SigNoz), and
 * running two tracers in one process double-instruments every span. Sentry's job here is errors.
 */
export function sentryOptions(opts: SentryOptions): Record<string, unknown> {
  const { serviceName } = opts;
  return {
    dsn: opts.dsn ?? process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
    release: process.env.SENTRY_RELEASE,
    // Never let the SDK attach IPs, cookies, headers or request bodies on its own initiative.
    sendDefaultPii: false,
    maxBreadcrumbs: 30,
    // Tracing belongs to the OTel pipeline; Sentry must not install a second OTel setup.
    tracesSampleRate: 0,
    skipOpenTelemetrySetup: true,
    initialScope: { tags: { service: serviceName } },
    ignoreErrors: IGNORED_ERROR_PATTERNS,
    /** Every outbound event is redacted. See `scrub.ts` for why this is not optional here. */
    beforeSend: (event: ScrubbableEvent) => scrubEvent(event),
    beforeSendTransaction: (event: ScrubbableEvent) => scrubEvent(event),
    beforeBreadcrumb: (crumb: { message?: unknown; data?: unknown } | null) =>
      crumb ? (scrubEvent(crumb as ScrubbableEvent) as typeof crumb) : crumb,
  };
}

/** Minimal structural view of whichever Sentry SDK the host process installed. */
export interface SentryLike {
  captureException(err: unknown, hint?: unknown): string;
  flush(timeout?: number): Promise<boolean>;
}

let sdk: SentryLike | null = null;

/**
 * Hand an already-initialised SDK (e.g. `@sentry/nextjs` inside a Next app) to this module, so
 * {@link captureError} routes through it instead of a second client.
 */
export function useSentry(instance: SentryLike): void {
  sdk = instance;
}

/**
 * Report an error, always. Logs a structured line unconditionally — the container log is the record
 * that exists whether or not a DSN is configured — and additionally forwards to Sentry when it is.
 * Never throws: a failure inside the reporter is swallowed after being logged.
 */
export function captureError(err: unknown, context: Record<string, unknown> = {}): void {
  const message = err instanceof Error ? err.message : String(err);
  rootLogger.error(message, { ...context, stack: err instanceof Error ? err.stack : undefined });
  if (!sdk) return;
  try {
    sdk.captureException(err, { extra: context });
  } catch {
    // Reporting the reporter's failure would recurse; the log line above already stands.
  }
}

/** Flush buffered events before the process exits. Resolves either way, never rejects. */
export async function flushSentry(timeoutMs = 2_000): Promise<void> {
  if (!sdk) return;
  try {
    await sdk.flush(timeoutMs);
  } catch {
    // Best effort — we are on the way out.
  }
}

export interface ProcessGuardOptions {
  serviceName: string;
  /**
   * Drain in-flight work before exit (close listeners, finish writes). Given a hard deadline; a
   * shutdown that hangs must not leave a process that answers no requests but never dies.
   */
  onShutdown?: () => Promise<void> | void;
  /** How long a graceful shutdown may take before the process is killed anyway. */
  shutdownTimeoutMs?: number;
}

/**
 * Install the process-level safety net every long-lived server needs and none of ours had.
 *
 * `unhandledRejection` and `uncaughtException` are FATAL in Node 20 by default: one stray rejection
 * anywhere — a client that dropped a WebSocket, a DNS blip inside a background task — took the whole
 * process down, and with `restart: unless-stopped` it came back with nothing recorded anywhere about
 * why. These handlers make the crash observable first (log + Sentry + flush) and then still exit,
 * because a process that has hit an unknown exception is in an unknown state and restarting clean is
 * safer than limping on.
 *
 * SIGTERM/SIGINT — what `docker compose` sends on every deploy — get a real graceful drain instead of
 * an instant kill mid-write.
 *
 * Idempotent: calling twice installs one set of handlers.
 */
let guardsInstalled = false;
export function installProcessGuards(opts: ProcessGuardOptions): void {
  if (guardsInstalled) return;
  guardsInstalled = true;
  const { serviceName, onShutdown, shutdownTimeoutMs = 10_000 } = opts;
  let shuttingDown = false;

  const finish = async (code: number): Promise<never> => {
    await flushSentry();
    process.exit(code);
  };

  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    rootLogger.info('shutting down', { service: serviceName, signal });
    // Hard deadline: a drain that never finishes must not wedge the container.
    const timer = setTimeout(() => {
      rootLogger.warn('graceful shutdown timed out; exiting', { service: serviceName });
      void finish(0);
    }, shutdownTimeoutMs);
    timer.unref?.();
    void (async () => {
      try {
        await onShutdown?.();
      } catch (err) {
        captureError(err, { service: serviceName, phase: 'shutdown' });
      }
      clearTimeout(timer);
      await finish(0);
    })();
  };

  process.on('unhandledRejection', (reason) => {
    captureError(reason, { service: serviceName, fatal: true, kind: 'unhandledRejection' });
    void finish(1);
  });
  process.on('uncaughtException', (err) => {
    captureError(err, { service: serviceName, fatal: true, kind: 'uncaughtException' });
    void finish(1);
  });
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

/** Test seam: forget the module-level SDK/guard state between cases. */
export function resetSentryForTests(): void {
  sdk = null;
  guardsInstalled = false;
}
