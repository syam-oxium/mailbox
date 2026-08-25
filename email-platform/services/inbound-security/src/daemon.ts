import { randomUUID } from 'node:crypto';
import { AuthVerifier, NodeDns } from '@email-platform/auth-email';
import { captureError, installProcessGuards } from '@email-platform/observability/sentry';
import { initNodeSentry } from '@email-platform/observability/sentry-node';
import { createInboundSecurity, createSmtpIngestServer, createVerifierAuthenticate } from './index';

/**
 * Standalone inbound SMTP daemon (run under pm2). Accepts mail on INBOUND_PORT (an unprivileged port;
 * an iptables rule redirects public :25 → here), runs each message through the inbound-security
 * pipeline, and POSTs the envelope to webmail's /api/inbound (the sole mailbox writer):
 * deliver/banner mail for filing, quarantined mail (disposition + reasons attached) for durable
 * retention and reviewer release. Rejected mail is final and never forwarded.
 *
 * Auth stance: REAL SPF/DKIM/DMARC over live DNS via @email-platform/auth-email's AuthVerifier
 * (public-barrel import — the same composition pattern huddle-sfu uses for @email-platform/huddle).
 * Verification failure/timeout degrades to all-`none` (delivered with a banner) — infrastructure
 * trouble never fabricates a pass (spoof slips through) or a fail (legit mail held). Known v1
 * limits: SPF is the IPv4 subset (a/mx/ptr terms skipped) and DKIM canonicalization is simplified,
 * so DMARC quarantine effectively gates on SPF alignment — which is exactly the forged-From case.
 */

const PORT = Number(process.env.INBOUND_PORT ?? 2525);
const WEBMAIL_URL = process.env.WEBMAIL_INBOUND_URL ?? 'http://127.0.0.1:3000/api/inbound';
const SECRET = process.env.INBOUND_SECRET ?? '';

/**
 * Deadline for the hand-off to webmail. Without one, a wedged webmail (a slow disk, a stuck mailbox
 * write) leaves the SMTP session open indefinitely: the sending MTA waits, the session holds a slot
 * against `maxClients`, and the MX quietly stops accepting mail with nothing in the logs. A bounded
 * wait turns that into a 451 the sender retries — mail is designed for exactly that. Generous,
 * because a large attachment really can take tens of seconds to file.
 */
const WEBMAIL_TIMEOUT_MS = Number(process.env.WEBMAIL_INBOUND_TIMEOUT_MS ?? 120_000);

/** POST a payload to webmail's internal inbound endpoint; throws on a non-2xx so SMTP answers 451. */
async function postToWebmail(payload: unknown): Promise<Response> {
  const res = await fetch(WEBMAIL_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-inbound-secret': SECRET },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(WEBMAIL_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`webmail delivery failed: ${res.status} ${await res.text().catch(() => '')}`);
  }
  return res;
}

/** Collapse control characters in header-derived values so one message = one log line, always. */
// eslint-disable-next-line no-control-regex -- matching control chars to strip them is the point
const clean = (s: string): string => s.replace(/[\u0000-\u001f\u007f]+/g, ' ');

// Error reporting first, so anything that fails during composition below is still captured.
await initNodeSentry({ serviceName: 'inbound' });

const inbound = createInboundSecurity().service;

const server = createSmtpIngestServer(
  {
    inbound,
    ids: { next: (prefix = 'inb') => `${prefix}-${randomUUID()}` },
    authenticate: createVerifierAuthenticate(new AuthVerifier(new NodeDns()), {
      onDegraded: (reason) => console.warn(`[inbound] auth degraded to none: ${clean(reason)}`),
    }),
    // Quarantined mail travels to webmail too — same endpoint, same secret — where it is retained
    // durably (content + reasons) for the admin review flow; release re-delivers it from there.
    forwardQuarantined: async (msg) => {
      await postToWebmail(msg);
    },
    deliver: async (msg) => {
      const res = await postToWebmail(msg);
      // Surface webmail's filing verdict: a 200 with zero filed recipients means the message was
      // accepted on the wire but destroyed (no provisioned active mailbox matched) — historically
      // the most confusing silent-loss path, so it must leave a trace in the container logs.
      const body = (await res.json().catch(() => null)) as {
        delivered?: number;
        dropped?: string[];
      } | null;
      if (body && (body.delivered === 0 || (body.dropped?.length ?? 0) > 0)) {
        console.warn(
          `[inbound] webmail filed ${body.delivered ?? 0} recipient(s); ` +
            `dropped (no active mailbox): ${clean(body.dropped?.join(', ') || 'none')}`,
        );
      }
    },
  },
  {
    banner: 'threadmail inbound',
    onError: (err) => captureError(err, { service: 'inbound', phase: 'ingest' }),
    // Server-level socket failures (a peer resetting mid-session). Without a listener these are
    // uncaught exceptions and the MX process dies; here they are recorded and the daemon lives.
    onServerError: (err) => captureError(err, { service: 'inbound', phase: 'socket' }),
    // One greppable line per ingested message — without this, accepted mail that the pipeline
    // withholds (spam/quarantine) or webmail drops leaves no operational trace at all.
    onProcessed: (r) =>
      console.log(
        `[inbound] processed disposition=${r.disposition} delivered=${r.delivered} ` +
          `forwarded=${r.forwarded} msgid=${clean(r.messageId)} from=${clean(r.from)} ` +
          `to=${clean(r.recipients.join(','))}`,
      ),
  },
);

// A stray rejection anywhere in the ingest path is fatal in Node by default; without these guards
// the MX vanished and restarted with no record of why. Also drains the listener on `docker compose`
// SIGTERM instead of cutting live SMTP sessions mid-DATA.
installProcessGuards({
  serviceName: 'inbound',
  onShutdown: async () => {
    await server.close();
  },
});

server.listen(PORT, '0.0.0.0').then(
  () => console.log(`[inbound] SMTP ingest listening on :${PORT} → ${WEBMAIL_URL}`),
  (err: unknown) => {
    captureError(err, { service: 'inbound', phase: 'bind', port: PORT });
    process.exit(1);
  },
);
