/**
 * Next.js server instrumentation hook (runs once per server process, before any request).
 *
 * Everything is env-gated and no-ops by default:
 *  - OTEL_EXPORTER_OTLP_ENDPOINT set -> traces to SigNoz (or any OTLP collector) via @vercel/otel.
 *  - SENTRY_DSN set                  -> server error capture via Sentry.
 * With neither set, production behaves exactly as it did before.
 *
 * Sentry is errors-only here: the platform's tracing story is OpenTelemetry, and letting Sentry
 * install its own OTel setup would double-instrument every span — hence `skipOpenTelemetrySetup`
 * and `tracesSampleRate: 0` in the shared options. Redaction (the reason this goes through a shared
 * module at all) is applied to every outbound event: see packages/observability/src/scrub.ts.
 *
 * The process guards are installed regardless of the DSN. An unhandled rejection is fatal in Node by
 * default, and Next's standalone server installs no handler of its own — so before this, the app
 * container could die mid-request with nothing but a restart line in the docker log.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    const { registerOTel } = await import('@vercel/otel');
    registerOTel({ serviceName: process.env.OTEL_SERVICE_NAME || 'admin-console' });
  }

  const { sentryOptions, useSentry, installProcessGuards, sentryEnabled } =
    await import('@email-platform/observability/sentry');

  if (sentryEnabled()) {
    const Sentry = await import('@sentry/nextjs');
    Sentry.init(sentryOptions({ serviceName: 'admin-console' }));
    // Route captureError() from shared server code through the SDK this app already installed,
    // rather than starting a second client in the same process.
    useSentry(Sentry);
  }

  installProcessGuards({ serviceName: 'admin-console' });
}
