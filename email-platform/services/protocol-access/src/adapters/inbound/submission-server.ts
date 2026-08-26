import { SMTPServer, type SMTPServerSession } from 'smtp-server';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import { validateSubmission, type SubmissionPolicy } from '../../domain/submission';
import {
  SubmissionRejectedError,
  type Authenticator,
  type ParsedSubmission,
  type SubmitPort,
} from '../../ports/outbound/store';
import { AuthThrottle, sleep } from './auth-throttle';
import type { TlsMaterial } from './pop3-server';

export interface SubmissionServerOptions {
  /** true → implicit TLS from byte one (:465). false → plaintext accept + STARTTLS upgrade (:587). */
  secure?: boolean;
  /** Absent → smtp-server's bundled self-signed localhost cert: dev/tests ONLY. */
  tls?: TlsMaterial;
  banner?: string;
  /** EHLO hostname the server announces. */
  hostname?: string;
  /** Concurrent-connection cap on the listener (default 200) — each session may buffer a message. */
  maxConnections?: number;
  /** Dev/tests only: permit AUTH before TLS on a plaintext listener. */
  allowInsecureAuth?: boolean;
  authFailDelayMs?: number;
  onError?: (err: unknown) => void;
  onConnection?: (info: { remoteAddress: string }) => void;
  onSubmitted?: (info: { user: string; recipients: number; sizeBytes: number }) => void;
}

export interface SubmissionDeps {
  auth: Authenticator;
  submit: SubmitPort;
  policy: SubmissionPolicy;
}

export interface SubmissionServer {
  listen(port: number, host?: string): Promise<void>;
  close(): Promise<void>;
  /** Swap the TLS certificate in place (Let's Encrypt renewal) without dropping the listener. */
  updateTls(material: TlsMaterial): void;
  readonly server: SMTPServer;
}

/** An SMTP error with the response code smtp-server writes back on the wire. */
function smtpError(code: number, message: string): Error & { responseCode: number } {
  return Object.assign(new Error(message), { responseCode: code });
}

/** Flatten mailparser's AddressObject | AddressObject[] into bare lower-cased addresses. */
function headerAddresses(value: AddressObject | AddressObject[] | undefined): Set<string> {
  const objects = Array.isArray(value) ? value : value ? [value] : [];
  const out = new Set<string>();
  for (const obj of objects) {
    for (const a of obj.value) {
      if (a.address) out.add(a.address.toLowerCase());
    }
  }
  return out;
}

/** Strip one layer of angle brackets from a Message-ID-shaped header value. */
function bareMessageId(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.replace(/^</, '').replace(/>$/, '') || undefined;
}

/**
 * Bucket the authoritative envelope recipients by the To/Cc headers: a recipient named in To goes
 * to `to`, named in Cc goes to `cc`, named in neither (a Bcc) goes to `bcc`. Addresses that appear
 * only in headers but not in the envelope are display-only and never sent to.
 */
export function bucketRecipients(
  envelopeRcpts: readonly string[],
  parsed: Pick<ParsedMail, 'to' | 'cc'>,
): { to: string[]; cc: string[]; bcc: string[] } {
  const toSet = headerAddresses(parsed.to);
  const ccSet = headerAddresses(parsed.cc);
  const to: string[] = [];
  const cc: string[] = [];
  const bcc: string[] = [];
  const seen = new Set<string>();
  for (const rcpt of envelopeRcpts) {
    const key = rcpt.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (toSet.has(key)) to.push(rcpt);
    else if (ccSet.has(key)) cc.push(rcpt);
    else bcc.push(rcpt);
  }
  return { to, cc, bcc };
}

/** Turn a parsed client message + session envelope into the submission the send pipeline consumes. */
export function toParsedSubmission(
  authenticatedUser: string,
  envelopeRcpts: readonly string[],
  parsed: ParsedMail,
): ParsedSubmission {
  const { to, cc, bcc } = bucketRecipients(envelopeRcpts, parsed);
  return {
    authenticatedUser,
    to,
    cc,
    bcc,
    subject: parsed.subject ?? '',
    ...(typeof parsed.html === 'string' && parsed.html ? { html: parsed.html } : {}),
    ...(parsed.text ? { text: parsed.text } : {}),
    ...(bareMessageId(parsed.inReplyTo) ? { inReplyTo: bareMessageId(parsed.inReplyTo) } : {}),
    attachments: (parsed.attachments ?? []).map((a) => ({
      filename: a.filename ?? 'attachment',
      contentType: a.contentType || 'application/octet-stream',
      contentBase64: a.content.toString('base64'),
      inline: a.contentDisposition === 'inline' || Boolean(a.cid),
      ...(a.cid ? { contentId: a.cid } : {}),
    })),
  };
}

/**
 * Authenticated SMTP submission (Doc-1 SYS-PROTO-001): the user-facing MSA on :465/:587. AUTH is
 * MANDATORY (no authOptional, TLS-gated by smtp-server), the submission policy gates recipients /
 * size / From-alignment, and accepted mail is handed to the SubmitPort — webmail's send pipeline,
 * which forces the actual From to the authenticated mailbox, DKIM-signs, files the Sent copy, and
 * relays. Never point clients at the internal Postfix: it has no auth and would be an open relay.
 */
export function createSubmissionServer(
  deps: SubmissionDeps,
  opts: SubmissionServerOptions = {},
): SubmissionServer {
  const throttle = new AuthThrottle(opts.authFailDelayMs ?? 750);

  const server = new SMTPServer({
    secure: opts.secure ?? false,
    ...(opts.tls ? { key: opts.tls.key, cert: opts.tls.cert } : {}),
    ...(opts.hostname ? { name: opts.hostname } : {}),
    banner: opts.banner ?? 'threadmail submission',
    size: deps.policy.maxMessageBytes,
    authMethods: ['PLAIN', 'LOGIN'],
    allowInsecureAuth: Boolean(opts.allowInsecureAuth),
    onConnect(session, callback) {
      opts.onConnection?.({ remoteAddress: session.remoteAddress ?? 'unknown' });
      callback();
    },
    onAuth(auth, session, callback) {
      const remote = session.remoteAddress ?? 'unknown';
      if (throttle.blocked(remote)) {
        return callback(smtpError(535, '5.7.8 Too many failed attempts — try again later'));
      }
      const username = (auth.username ?? '').trim();
      const password = auth.password ?? '';
      deps.auth
        .verify(username, password)
        .then(async (mailboxId) => {
          if (!mailboxId) {
            await sleep(throttle.failed(remote));
            return callback(smtpError(535, '5.7.8 Authentication failed'));
          }
          throttle.succeeded(remote);
          return callback(null, { user: mailboxId });
        })
        .catch((err) => {
          opts.onError?.(err);
          callback(smtpError(451, '4.3.0 Temporary authentication failure'));
        });
    },
    onRcptTo(address, session, callback) {
      if (session.envelope.rcptTo.length >= deps.policy.recipientsPerMessageCap) {
        return callback(smtpError(452, '4.5.3 Too many recipients'));
      }
      callback();
    },
    onData(stream, session, callback) {
      const chunks: Buffer[] = [];
      let bytes = 0;
      stream.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        // Keep draining past the cap so the SMTP dialogue completes, but stop buffering.
        if (bytes <= deps.policy.maxMessageBytes) chunks.push(chunk);
      });
      stream.once('error', (err) => {
        opts.onError?.(err);
        callback(smtpError(451, '4.3.0 Temporary failure, please retry'));
      });
      stream.once('end', () => {
        void handleData(Buffer.concat(chunks), bytes, stream.sizeExceeded === true, session).then(
          (result) => callback(result.err ?? null, result.message),
          (err) => {
            opts.onError?.(err);
            callback(smtpError(451, '4.3.0 Temporary failure, please retry'));
          },
        );
      });
    },
  });

  async function handleData(
    raw: Buffer,
    sizeBytes: number,
    sizeExceeded: boolean,
    session: SMTPServerSession,
  ): Promise<{ err?: Error; message?: string }> {
    const user = typeof session.user === 'string' ? session.user : '';
    if (!user) return { err: smtpError(530, '5.7.0 Authentication required') };
    if (sizeExceeded || sizeBytes > deps.policy.maxMessageBytes) {
      return { err: smtpError(552, '5.3.4 Message exceeds the size limit') };
    }

    const rcpts = session.envelope.rcptTo.map((r) => r.address);
    const parsed = await simpleParser(raw);
    const headerFrom = parsed.from?.value?.[0]?.address ?? '';
    if (!headerFrom) return { err: smtpError(550, '5.6.0 Missing From header') };

    // The From a client may claim is policy-gated (domain alignment at minimum); the pipeline then
    // forces the ACTUAL From to the authenticated mailbox, so nothing rides on this alone.
    const verdict = validateSubmission(
      { authenticatedUser: user, from: headerFrom, to: rcpts, sizeBytes },
      deps.policy,
    );
    if (!verdict.ok) return { err: smtpError(550, `5.7.1 ${verdict.error.message}`) };

    const submission = toParsedSubmission(user, rcpts, parsed);
    try {
      await deps.submit.submit(submission);
    } catch (err) {
      if (err instanceof SubmissionRejectedError) {
        return { err: smtpError(550, `5.7.1 ${err.message}`) };
      }
      throw err; // → 451, client retries
    }
    opts.onSubmitted?.({ user, recipients: rcpts.length, sizeBytes });
    // smtp-server prefixes the 250 reply code itself — the message is only the text after it.
    return { message: '2.0.0 Accepted for delivery' };
  }

  // smtp-server re-emits connection-level socket errors (an ECONNRESET mid-transaction, ETIMEDOUT…)
  // as server-level 'error' events; with no persistent listener each one would be an uncaught
  // exception that kills the whole daemon. Routine client failures must only be log lines.
  server.on('error', (err) => opts.onError?.(err));
  // Cap concurrent sessions on the underlying net/tls server (each may buffer up to the size cap).
  server.server.maxConnections = opts.maxConnections ?? 200;

  return {
    server,
    listen(port: number, host = '0.0.0.0'): Promise<void> {
      return new Promise((resolve, reject) => {
        const onError = (err: Error): void => reject(err);
        server.once('error', onError);
        server.listen(port, host, () => {
          server.removeListener('error', onError);
          resolve();
        });
      });
    },
    close(): Promise<void> {
      return new Promise((resolve) => server.close(() => resolve()));
    },
    updateTls(material: TlsMaterial): void {
      server.updateSecureContext({ key: material.key, cert: material.cert });
    },
  };
}
