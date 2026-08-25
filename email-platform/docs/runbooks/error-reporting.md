# Error reporting (Sentry)

Turning crash reporting on for the self-hosted deployment, what it does and does not send, and how to
read what arrives.

Everything here is **off by default**. With `SENTRY_DSN` unset, every code path below is an inert
no-op, no SDK is loaded, and the deployment behaves exactly as it did before. Switching it on is a
`.env` edit plus a deploy — no code change.

## What is instrumented

Four long-lived server processes, plus the browser:

| Process              | SDK              | Wired in                                                    |
| -------------------- | ---------------- | ----------------------------------------------------------- |
| webmail (Next)       | `@sentry/nextjs` | `apps/webmail/instrumentation.ts`                           |
| admin-console (Next) | `@sentry/nextjs` | `apps/admin-console/instrumentation.ts`                     |
| inbound SMTP daemon  | `@sentry/node`   | `services/inbound-security/src/daemon.ts`                   |
| huddle-sfu gateway   | `@sentry/node`   | `services/huddle-sfu/src/gateway.ts`                        |
| browser (both apps)  | `@sentry/nextjs` | `app/error.tsx`, `app/global-error.tsx` via `error-report.ts` |

All of them share one options builder and one redaction pass —
`packages/observability/src/sentry.ts` and `scrub.ts`. Nothing calls `Sentry.init` with its own
ad-hoc options, so there is exactly one place to change the policy.

## Turning it on

Add to `/opt/email-platform/deploy/compose/.env`:

```
SENTRY_DSN=https://<key>@<your-sentry-host>/<project>
SENTRY_ENVIRONMENT=production
SENTRY_RELEASE=<the deployed commit SHA>
# Optional — browser-side reporting. Compiled INTO the client bundle, so a change needs a rebuild.
NEXT_PUBLIC_SENTRY_DSN=https://<key>@<your-sentry-host>/<project>
```

Then redeploy (`docker compose up -d --build` on the box, or push to `main`).

`NEXT_PUBLIC_SENTRY_DSN` is a **build** arg, not a runtime variable: Next inlines `NEXT_PUBLIC_*`
into the client bundle at `next build` time. Setting it in `.env` is enough because
`docker-compose.yml` passes it through to `Dockerfile.next` as a build arg — but it only takes
effect on a build, never on a plain restart.

Confirm it took, per container:

```bash
docker compose logs webmail inbound huddle-sfu | grep 'sentry initialised'
```

## What is deliberately NOT sent

This is a mail platform. The redaction rules exist because an error report is the easiest way for a
customer's correspondence to leave the box unnoticed — an exception message routinely embeds the
string that failed to parse, and here that string is somebody's mail.

- **Request bodies — never.** Dropped wholesale, in every event.
- **Email addresses** anywhere in a message, exception value, breadcrumb, tag or extra → `[email]`.
- **Credentials**: anything under a key named like a secret/token/password/cookie/signature, any
  `Bearer`/`Basic` value, any JWT-shaped or long-hex blob → `[redacted]`.
- **Authorization, Cookie, `x-inbound-secret`, `x-chat-bridge-secret` headers** → dropped entirely.
- **URL query values** → replaced; the path and parameter *names* survive.
- **`user`** → reduced to an opaque id, or dropped. Use `pseudonymousUserId()`
  (`observability/sentry-node`) if you need per-account grouping; it is a DSN-salted digest, not an
  address.
- **Strings over 2 KB** → truncated.
- **Session replay** → off. It would record the user's inbox.
- **Tracing** → off (`tracesSampleRate: 0`). Tracing belongs to the OpenTelemetry/SigNoz pipeline;
  two tracers in one process double-instrument every span, hence `skipOpenTelemetrySetup`.

The rules live in `packages/observability/src/scrub.ts` and are covered by
`scrub.test.ts`. **Change them there**, not at a call site — a redaction rule that only some
processes apply is not a redaction rule.

## Noise that is filtered out

`ECONNRESET`, `EPIPE`, `ERR_STREAM_PREMATURE_CLOSE`, `AbortError` and Next's `NEXT_REDIRECT` /
`NEXT_NOT_FOUND` control-flow throws are ignored. All of them mean "a client went away", which for a
mail client is normal behaviour, not a defect. Browser-side, extension noise
(`ResizeObserver loop`, `Failed to fetch`) is filtered too.

If you find yourself wanting to un-ignore one of these, the useful question is usually "why so many
at once", which the container logs answer better than a stack trace would.

## Reading a report

Every event carries a `service` tag (`webmail` / `admin-console` / `inbound` / `huddle-sfu`) and,
when `SENTRY_RELEASE` is set, the release. Fatal process-level crashes additionally carry
`fatal: true` and `kind: unhandledRejection | uncaughtException` — those mean the container *died*
and was restarted by Docker, which is the class of event worth alerting on.

Source maps are not uploaded, so production browser stacks are minified. Wire
`SENTRY_AUTH_TOKEN` + `withSentryConfig` if that becomes the bottleneck; it was left out because it
changes the webpack build for both apps and buys nothing until the volume of browser reports
justifies it.

## When Sentry is off

Nothing is lost, only aggregated. `captureError()` writes a structured JSON line to stdout
regardless of the DSN, so `docker compose logs` remains the record of every error the reporter would
have sent — including the fatal ones, which previously left nothing behind but a restart.

## Health probes

Independent of Sentry, each app container exposes `GET /api/health` and the inbound daemon is probed
by a TCP connect to `:25`. `/api/health` returns 503 when the durable data volume is unreachable —
the failure mode where the process is happily "up" while every request 500s, which `restart:
unless-stopped` cannot see.

```bash
docker compose ps          # STATUS column shows healthy / unhealthy
curl -s localhost:3000/api/health
```

Note that Docker Compose does **not** restart a merely-unhealthy container (only Swarm does). The
probe makes the state visible; acting on it is still the operator's call.
