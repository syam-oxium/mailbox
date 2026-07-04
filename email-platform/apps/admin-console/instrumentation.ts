/**
 * Next.js server instrumentation hook. Everything here is env-gated no-ops by default:
 *  - OTEL_EXPORTER_OTLP_ENDPOINT set -> traces to SigNoz (or any OTLP collector) via @vercel/otel.
 *  - SENTRY_DSN set                  -> server error capture via Sentry (errors only; tracing is
 *    left to OpenTelemetry, so Sentry must not install its own OTel setup).
 * With neither set, production behaves exactly as before.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    const { registerOTel } = await import('@vercel/otel');
    registerOTel({ serviceName: process.env.OTEL_SERVICE_NAME || 'admin-console' });
  }

  if (process.env.SENTRY_DSN) {
    const Sentry = await import('@sentry/nextjs');
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
      release: process.env.SENTRY_RELEASE,
      tracesSampleRate: 0,
      // OTel pipeline (SigNoz) owns tracing; Sentry only captures errors.
      skipOpenTelemetrySetup: true,
    });
  }
}
