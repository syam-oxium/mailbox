import { randomUUID } from 'node:crypto';
import { createInboundSecurity, createSmtpIngestServer } from './index';
import type { AuthResults } from './domain/pipeline';

/**
 * Standalone inbound SMTP daemon (run under pm2). Accepts mail on INBOUND_PORT (an unprivileged port;
 * an iptables rule redirects public :25 → here), runs each message through the inbound-security
 * pipeline, and POSTs the deliverable envelope to webmail's /api/inbound (the sole mailbox writer).
 *
 * v1 auth stance: messages are marked authenticated so legitimate mail is delivered rather than held.
 * Real SPF/DKIM/DMARC validation (e.g. via `mailauth`) is the next hardening step — wire it into the
 * `authenticate` hook below and the pipeline's spoof checks start gating on real results.
 */

const PORT = Number(process.env.INBOUND_PORT ?? 2525);
const WEBMAIL_URL = process.env.WEBMAIL_INBOUND_URL ?? 'http://127.0.0.1:3000/api/inbound';
const SECRET = process.env.INBOUND_SECRET ?? '';

const AUTHENTICATED: AuthResults = { spf: 'pass', dkim: 'pass', dmarc: 'pass', arc: 'none' };

/** Collapse control characters in header-derived values so one message = one log line, always. */
// eslint-disable-next-line no-control-regex -- matching control chars to strip them is the point
const clean = (s: string): string => s.replace(/[\u0000-\u001f\u007f]+/g, ' ');

const inbound = createInboundSecurity().service;

const server = createSmtpIngestServer(
  {
    inbound,
    ids: { next: (prefix = 'inb') => `${prefix}-${randomUUID()}` },
    authenticate: async () => AUTHENTICATED,
    deliver: async (msg) => {
      const res = await fetch(WEBMAIL_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-inbound-secret': SECRET },
        body: JSON.stringify(msg),
      });
      if (!res.ok) {
        throw new Error(
          `webmail delivery failed: ${res.status} ${await res.text().catch(() => '')}`,
        );
      }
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
    onError: (err) => console.error('[inbound] ingest error:', err),
    // One greppable line per ingested message — without this, accepted mail that the pipeline
    // withholds (spam/quarantine) or webmail drops leaves no operational trace at all.
    onProcessed: (r) =>
      console.log(
        `[inbound] processed disposition=${r.disposition} delivered=${r.delivered} ` +
          `msgid=${clean(r.messageId)} from=${clean(r.from)} to=${clean(r.recipients.join(','))}`,
      ),
  },
);

server.listen(PORT, '0.0.0.0').then(
  () => console.log(`[inbound] SMTP ingest listening on :${PORT} → ${WEBMAIL_URL}`),
  (err: unknown) => {
    console.error('[inbound] failed to bind', err);
    process.exit(1);
  },
);
