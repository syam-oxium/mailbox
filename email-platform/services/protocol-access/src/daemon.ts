import {
  createPop3Server,
  createSubmissionServer,
  ensureSelfSignedCert,
  InMemoryMaildropLocks,
  loadTlsMaterial,
  watchTlsMaterial,
  WebmailGateway,
  type LoadedTls,
  type SubmissionPolicy,
} from './index';

/**
 * Standalone protocol-access daemon: the user-facing POP3S (:995) retrieval server and the
 * authenticated SMTP submission server (:465 implicit TLS, :587 STARTTLS) — what a phone's mail app
 * (iOS Mail "Other → POP") talks to. It is a STATELESS protocol edge, the same shape as the :25
 * inbound daemon: authentication, maildrop reads, deletions, and submissions all go over HTTP to
 * webmail's secret-gated /api/protocol endpoints, because webmail is the sole mailbox writer and
 * the only process that can synthesize RFC 822 text from the stored messages + blob store.
 *
 * TLS: Caddy cannot front raw TCP, so this daemon terminates TLS itself. In production it reads the
 * certificate Caddy obtained for MAIL_CLIENT_HOSTNAME (caddy_data mounted read-only; see the
 * Caddyfile's mail-host site block), waits for the first issuance, and hot-swaps renewals in place.
 */

const POP3S_PORT = Number(process.env.POP3S_PORT ?? 995);
const SUBMISSION_TLS_PORT = Number(process.env.SUBMISSION_TLS_PORT ?? 465);
const SUBMISSION_STARTTLS_PORT = Number(process.env.SUBMISSION_STARTTLS_PORT ?? 587);
const WEBMAIL_URL = (process.env.WEBMAIL_PROTOCOL_URL ?? 'http://127.0.0.1:3000').replace(
  /\/$/,
  '',
);
const SECRET = process.env.PROTOCOL_SECRET || process.env.INBOUND_SECRET || '';
const HOSTNAME = process.env.MAIL_CLIENT_HOSTNAME?.trim() || 'localhost';
const INSECURE_DEV = process.env.PROTOCOL_INSECURE_DEV === 'true';
const TLS_POLL_STARTUP_MS = 15_000;
const TLS_RENEWAL_POLL_MS = 6 * 60 * 60_000;

const policy: SubmissionPolicy = {
  recipientsPerMessageCap: Number(process.env.SUBMISSION_MAX_RECIPIENTS ?? 100),
  // Matches webmail's 30 MiB decoded inbound cap; sendComposed's own 25 MiB attachment cap still applies.
  maxMessageBytes: Number(process.env.SUBMISSION_MAX_BYTES ?? 30 * 1024 * 1024),
  enforceFromAlignment: true,
};

/** Collapse control characters in wire-derived values so one event = one log line, always. */
// eslint-disable-next-line no-control-regex -- matching control chars to strip them is the point
const clean = (s: string): string => s.replace(/[\u0000-\u001f\u007f]+/g, ' ');

async function resolveTls(): Promise<LoadedTls | null> {
  if (INSECURE_DEV) {
    // Dev profile: POP3 goes plaintext and submission uses a generated self-signed localhost cert.
    return null;
  }
  const first = await loadTlsMaterial(process.env);
  if (first) return first;
  if (!process.env.PROTOCOL_TLS_CADDY_DIR && !process.env.PROTOCOL_TLS_KEY) {
    console.error(
      '[protocol] no TLS source configured — set PROTOCOL_TLS_KEY/PROTOCOL_TLS_CERT or ' +
        'PROTOCOL_TLS_CADDY_DIR (or PROTOCOL_INSECURE_DEV=true for local development only)',
    );
    process.exit(1);
  }
  // Caddy may still be obtaining the first certificate (fresh deploy) — wait for it rather than
  // crash-looping; the listeners bind only once real TLS material exists.
  console.log(`[protocol] waiting for TLS material for ${HOSTNAME}…`);
  for (let attempt = 1; ; attempt += 1) {
    await new Promise((r) => setTimeout(r, TLS_POLL_STARTUP_MS));
    const material = await loadTlsMaterial(process.env);
    if (material) return material;
    // Keep the wait visible in the container logs — a never-issued certificate (DNS not pointing
    // here, ACME failing) otherwise looks like a silent hang with published-but-dead ports.
    if (attempt % 20 === 0) {
      console.warn(
        `[protocol] still waiting for TLS material for ${HOSTNAME} ` +
          `(${Math.round((attempt * TLS_POLL_STARTUP_MS) / 60000)} min) — check the Caddy site ` +
          'block, DNS, and that the hostname resolves to this server',
      );
    }
  }
}

async function main(): Promise<void> {
  if (!SECRET) {
    console.error('[protocol] PROTOCOL_SECRET (or INBOUND_SECRET) must be set');
    process.exit(1);
  }

  const gateway = new WebmailGateway({ baseUrl: WEBMAIL_URL, secret: SECRET });
  const locks = new InMemoryMaildropLocks();

  let tls = await resolveTls();
  if (!tls && INSECURE_DEV) {
    tls = await ensureSelfSignedCert(
      process.env.PROTOCOL_DEV_CERT_DIR ?? '/tmp/protocol-access-dev-cert',
    ).catch((err) => {
      console.warn(`[protocol] could not generate a dev certificate: ${String(err)}`);
      return null;
    });
  }
  if (tls) console.log(`[protocol] TLS material: ${tls.source}`);
  else console.warn('[protocol] running WITHOUT real TLS — development mode only');

  const tlsOrUndefined = tls?.material;

  const pop3 = createPop3Server(
    { store: gateway, auth: gateway, locks },
    {
      ...(tlsOrUndefined ? { tls: tlsOrUndefined } : {}),
      banner: HOSTNAME,
      onError: (err) => console.error('[protocol] pop3 error:', err),
      onConnection: (c) => console.log(`[protocol] pop3 connect from=${clean(c.remoteAddress)}`),
      onConnectionClosed: (c) =>
        console.log(
          `[protocol] pop3 disconnect from=${clean(c.remoteAddress)} commands=${c.commands}`,
        ),
    },
  );

  const submissionOpts = (secure: boolean) =>
    ({
      secure,
      ...(tlsOrUndefined ? { tls: tlsOrUndefined } : {}),
      hostname: HOSTNAME,
      banner: 'threadmail submission',
      ...(INSECURE_DEV ? { allowInsecureAuth: true } : {}),
      onError: (err: unknown) => console.error('[protocol] submission error:', err),
      onConnection: (c: { remoteAddress: string }) =>
        console.log(`[protocol] submission connect from=${clean(c.remoteAddress)}`),
      onSubmitted: (s: { user: string; recipients: number; sizeBytes: number }) =>
        console.log(
          `[protocol] submitted user=${clean(s.user)} recipients=${s.recipients} bytes=${s.sizeBytes}`,
        ),
    }) as const;

  const submissionTls = createSubmissionServer(
    { auth: gateway, submit: gateway, policy },
    {
      ...submissionOpts(true),
    },
  );
  const submissionStartTls = createSubmissionServer(
    { auth: gateway, submit: gateway, policy },
    {
      ...submissionOpts(false),
    },
  );

  const listeners: Array<Promise<void>> = [];
  if (POP3S_PORT > 0) {
    listeners.push(
      pop3
        .listen(POP3S_PORT)
        .then(() => console.log(`[protocol] POP3S listening on :${POP3S_PORT}`)),
    );
  }
  if (SUBMISSION_TLS_PORT > 0 && tlsOrUndefined) {
    listeners.push(
      submissionTls
        .listen(SUBMISSION_TLS_PORT)
        .then(() =>
          console.log(`[protocol] submission (TLS) listening on :${SUBMISSION_TLS_PORT}`),
        ),
    );
  }
  if (SUBMISSION_STARTTLS_PORT > 0) {
    listeners.push(
      submissionStartTls
        .listen(SUBMISSION_STARTTLS_PORT)
        .then(() =>
          console.log(`[protocol] submission (STARTTLS) listening on :${SUBMISSION_STARTTLS_PORT}`),
        ),
    );
  }

  await Promise.all(listeners).catch((err) => {
    console.error('[protocol] failed to bind', err);
    process.exit(1);
  });
  console.log(`[protocol] ready — webmail gateway ${WEBMAIL_URL}, host ${HOSTNAME}`);

  if (tls && !INSECURE_DEV) {
    watchTlsMaterial(process.env, tls, TLS_RENEWAL_POLL_MS, (next) => {
      console.log(`[protocol] TLS material renewed: ${next.source}`);
      pop3.updateTls(next.material);
      submissionTls.updateTls(next.material);
      submissionStartTls.updateTls(next.material);
    });
  }
}

main().catch((err) => {
  console.error('[protocol] fatal startup error', err);
  process.exit(1);
});
