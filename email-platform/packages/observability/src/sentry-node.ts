/**
 * `@sentry/node` bootstrap for the platform's PLAIN Node daemons (the inbound SMTP ingest and the
 * huddle-sfu signaling gateway) — the processes that have no framework SDK of their own.
 *
 * Split out from `sentry.ts` on purpose, and the split is load-bearing: Next.js compiles
 * `instrumentation.ts` with webpack, webpack follows dynamic imports, and `@sentry/node` drags in an
 * OpenTelemetry instrumentation tree (`diagnostics_channel`, `node:child_process`,
 * `import-in-the-middle`) that a Next bundle cannot resolve. Merely MENTIONING `@sentry/node` in a
 * module the Next apps import breaks their build outright. Keeping it in this file — which only the
 * daemons import — is what lets both kinds of process share the same options and redaction.
 */
import { createHash } from 'node:crypto';
import { rootLogger } from './logger';
import {
  sentryEnabled,
  sentryOptions,
  useSentry,
  type SentryLike,
  type SentryOptions,
} from './sentry';

/**
 * Initialise the Node SDK for a daemon and register it as the process's reporter, so `captureError`
 * routes through it. No-op (returns false) without a DSN. Safe to call more than once. Never throws:
 * a broken reporter must not take down the process it exists to report on.
 */
export async function initNodeSentry(opts: SentryOptions): Promise<boolean> {
  if (!sentryEnabled(opts.dsn ?? process.env.SENTRY_DSN)) return false;
  try {
    const Sentry = (await import('@sentry/node')) as unknown as SentryLike & {
      init(o: Record<string, unknown>): void;
    };
    Sentry.init(sentryOptions(opts));
    useSentry(Sentry);
    rootLogger.info('sentry initialised', { service: opts.serviceName });
    return true;
  } catch (err) {
    rootLogger.error('sentry init failed', {
      service: opts.serviceName,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * A stable, non-reversible id for a user, so reports can be grouped per-account without ever
 * carrying an address off the box. Salted with the DSN — which is deployment-specific and not
 * public — so the digests are not comparable across installs, nor brute-forceable from a known
 * address list alone.
 *
 * Lives here rather than in `sentry.ts` because `node:crypto` is unavailable in the Next EDGE
 * runtime, which also compiles `instrumentation.ts`.
 */
export function pseudonymousUserId(email: string, salt = process.env.SENTRY_DSN ?? ''): string {
  return createHash('sha256').update(`${salt}:${email.toLowerCase()}`).digest('hex').slice(0, 16);
}
