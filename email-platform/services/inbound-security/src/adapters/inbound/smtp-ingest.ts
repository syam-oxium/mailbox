import { createHash } from 'node:crypto';
import { SMTPServer } from 'smtp-server';
import { simpleParser, type ParsedMail, type AddressObject } from 'mailparser';
import type { InboundSecurityService } from '../../application/inbound-service';
import type { AuthResults, InboundMessage } from '../../domain/pipeline';
import type { Disposition } from '../../domain/disposition';
import type { IdGenerator } from '../../ports/outbound/ports';

/**
 * Real inbound SMTP ingest (Doc-1 SYS-INB-001..007). A public MX-facing SMTP daemon that accepts a
 * message over the wire, parses the MIME, runs it through the inbound-security pipeline (spam,
 * malware sandbox, spoof/auth, content compliance), and — only for deliverable dispositions — hands
 * it to a `deliver` callback (the caller wires that to a mailbox). Quarantined / rejected mail is
 * retained by the pipeline (journal + quarantine store) and never reaches the inbox.
 *
 * This adapter deliberately does NOT import the mailbox package (cross-service imports are forbidden
 * by SYS-ARCH-002); composition happens in the app/deployment entrypoint via `deliver`.
 */

/**
 * An attachment on the delivered envelope — carries the raw BYTES (base64-encoded for JSON transport)
 * alongside the scanning metadata. The security-domain `InboundMessage` keeps metadata only (bytes
 * would violate its purity); the raw bytes are threaded onto the deliver envelope here, straight from
 * the parsed MIME, so the mailbox can store them durably.
 */
export interface DeliverableAttachment {
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  /** Base64-encoded attachment bytes (JSON-safe over the wire; ~1.35× the byte size). */
  contentBase64: string;
  inline: boolean;
  contentId?: string;
}

export interface DeliverableMessage {
  from: string;
  to: string[];
  subject: string;
  /** HTML body when present, else the plain-text body. */
  body: string;
  messageIdHeader: string;
  /** Message-IDs this message threads onto (References + In-Reply-To), for conversation grouping. */
  references: string[];
  attachments: DeliverableAttachment[];
}

export type Deliver = (msg: DeliverableMessage) => Promise<void>;

/**
 * A quarantined message forwarded for durable retention: the full deliverable envelope plus the
 * pipeline's non-deliver stage reasons. Without this hand-off the daemon's quarantine is a
 * metadata-only record in process-local memory — the content is gone and a later "release" can
 * never re-deliver anything.
 */
export interface QuarantinedMessage extends DeliverableMessage {
  disposition: 'quarantine';
  reasons: string[];
}

export type ForwardQuarantined = (msg: QuarantinedMessage) => Promise<void>;

export interface AuthContext {
  remoteAddress?: string;
  mailFrom?: string;
  /**
   * SMTP envelope recipients (RCPT TO). RFC 5321 makes these authoritative for delivery — the To
   * header is display metadata, and keying delivery off it silently loses Bcc'd/Cc'd mail (an
   * automated notifier commonly Bcc's the real recipient).
   */
  rcptTo?: string[];
}

/**
 * Resolves SPF/DKIM/DMARC/ARC for a received message. The default is conservative — every result is
 * `none` (i.e. unauthenticated) so the pipeline treats unauthenticated senders as suspicious. The
 * production daemon injects `createVerifierAuthenticate` (real SPF/DKIM/DMARC over live DNS).
 * `parsed` is the already-parsed MIME when the caller has it (ingestRaw always does), so the hook
 * need not parse the raw bytes a second time.
 */
export type Authenticate = (
  raw: Buffer,
  ctx: AuthContext,
  parsed?: ParsedMail,
) => Promise<AuthResults>;

const UNAUTHENTICATED: AuthResults = { spf: 'none', dkim: 'none', dmarc: 'none', arc: 'none' };

/** Dispositions that should land in a mailbox. Spam/quarantine/reject are withheld from the inbox. */
const DELIVERABLE: ReadonlySet<Disposition> = new Set<Disposition>(['deliver', 'banner']);

export interface IngestDeps {
  inbound: Pick<InboundSecurityService, 'process'>;
  deliver: Deliver;
  ids: IdGenerator;
  authenticate?: Authenticate;
  /**
   * Receives quarantined messages (envelope + content + reasons) for durable retention and later
   * reviewer release. Optional: without it quarantined mail is withheld and its content dropped
   * (the pre-retention behavior). Rejected mail is NEVER forwarded — a reject is final.
   */
  forwardQuarantined?: ForwardQuarantined;
}

export interface IngestResult {
  disposition: Disposition;
  delivered: boolean;
  /** True when a quarantined message's content was handed to `forwardQuarantined`. */
  forwarded: boolean;
  from: string;
  /** The recipients delivery targeted: envelope RCPT TO when present, else the To-header addresses. */
  recipients: string[];
  /** Canonical (bracket-free) Message-ID — correlates log lines to a specific message. */
  messageId: string;
  quarantineId?: string;
}

function addresses(field: AddressObject | AddressObject[] | undefined): string[] {
  if (!field) return [];
  const list = Array.isArray(field) ? field : [field];
  return list.flatMap((obj) =>
    obj.value.map((v) => v.address).filter((a): a is string => Boolean(a)),
  );
}

function bodyOf(parsed: ParsedMail): string {
  return typeof parsed.html === 'string' ? parsed.html : (parsed.text ?? '');
}

/** De-duplicate addresses case-insensitively, preserving order and the first-seen spelling. */
function dedupeAddresses(list: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const addr of list) {
    const key = addr.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(addr);
  }
  return out;
}

/** Strip the RFC 5322 angle brackets so stored/compared Message-IDs are canonical (`id@host`). */
function stripMsgId(id: string): string {
  return id.trim().replace(/^<|>$/g, '');
}

/**
 * Collect the Message-IDs this message threads onto, from the References and In-Reply-To headers.
 * mailparser hands back a string or string[] for each; we normalize to a de-duplicated,
 * bracket-free string[] so the mailbox can follow them to an existing conversation (matching our
 * bracket-free stored Message-IDs) instead of guessing by subject.
 */
export function threadingReferences(parsed: ParsedMail): string[] {
  const refs = new Set<string>();
  for (const field of [parsed.references, parsed.inReplyTo]) {
    if (typeof field === 'string') {
      for (const id of field.split(/\s+/)) if (id) refs.add(stripMsgId(id));
    } else if (Array.isArray(field)) {
      for (const id of field) if (id) refs.add(stripMsgId(id));
    }
  }
  return [...refs];
}

/** Pure mapping from a parsed MIME message to the pipeline's InboundMessage (unit-testable). */
export function toInboundMessage(
  id: string,
  parsed: ParsedMail,
  auth: AuthResults,
): InboundMessage {
  return {
    id,
    from: parsed.from?.value[0]?.address ?? '',
    to: addresses(parsed.to),
    subject: parsed.subject ?? '',
    body: bodyOf(parsed),
    auth,
    attachments: (parsed.attachments ?? []).map((att) => ({
      filename: att.filename?.trim() || 'attachment',
      sha256: createHash('sha256').update(att.content).digest('hex'),
      sizeBytes: att.size ?? att.content.length,
    })),
  };
}

/**
 * Pure mapping from a parsed MIME message to the delivered-envelope attachments (raw bytes + scanning
 * metadata). Kept separate from {@link toInboundMessage} — that shapes the purity-preserving pipeline
 * message (metadata only); this carries the bytes the mailbox needs to store them durably.
 */
export function toDeliverableAttachments(parsed: ParsedMail): DeliverableAttachment[] {
  return (parsed.attachments ?? []).map((att) => {
    const inline = att.contentDisposition === 'inline' || att.related === true;
    return {
      filename: att.filename?.trim() || 'attachment',
      contentType: att.contentType || 'application/octet-stream',
      sizeBytes: att.size ?? att.content.length,
      sha256: createHash('sha256').update(att.content).digest('hex'),
      contentBase64: att.content.toString('base64'),
      inline,
      ...(att.contentId ? { contentId: att.contentId.replace(/^<|>$/g, '') } : {}),
    };
  });
}

/**
 * Ingest one raw RFC822 message: parse → authenticate → run the security pipeline → deliver when the
 * disposition permits. Exposed separately from the SMTP server so it can be exercised without a
 * socket.
 */
export async function ingestRaw(
  deps: IngestDeps,
  raw: Buffer,
  ctx: AuthContext,
): Promise<IngestResult> {
  const parsed = await simpleParser(raw);
  const auth = deps.authenticate ? await deps.authenticate(raw, ctx, parsed) : UNAUTHENTICATED;
  const id = deps.ids.next('inb');
  const msg = toInboundMessage(id, parsed, auth);
  const result = await deps.inbound.process(msg);
  const delivered = DELIVERABLE.has(result.disposition);
  // Envelope recipients are authoritative (see AuthContext.rcptTo); the header list is a fallback
  // for callers that exercise ingestRaw without an SMTP session. Deduplicated case-insensitively —
  // RFC 5321 permits a sender to repeat RCPT TO, and filing the message twice would follow.
  const envelopeRcpts = (ctx.rcptTo ?? []).map((r) => r.trim()).filter(Boolean);
  const recipients = dedupeAddresses(envelopeRcpts.length > 0 ? envelopeRcpts : msg.to);
  const messageId = parsed.messageId ? stripMsgId(parsed.messageId) : `${id}@ingest`;
  const envelope: DeliverableMessage = {
    from: msg.from,
    to: recipients,
    subject: msg.subject,
    body: msg.body,
    messageIdHeader: messageId,
    references: threadingReferences(parsed),
    attachments: toDeliverableAttachments(parsed),
  };
  let forwarded = false;
  if (delivered) {
    await deps.deliver(envelope);
  } else if (result.disposition === 'quarantine' && deps.forwardQuarantined) {
    // Retain the held message: same envelope the mailbox would have filed, plus the pipeline's
    // reasons — so a reviewer sees WHY it was held and a release re-delivers exactly what arrived.
    const reasons = result.pipeline.stages
      .filter((s) => s.disposition !== 'deliver')
      .map((s) => `${s.stage}:${s.reason}`);
    await deps.forwardQuarantined({ ...envelope, disposition: 'quarantine', reasons });
    forwarded = true;
  }
  return {
    disposition: result.disposition,
    delivered,
    forwarded,
    from: msg.from,
    recipients,
    messageId,
    ...(result.quarantineId ? { quarantineId: result.quarantineId } : {}),
  };
}

export interface SmtpIngestServer {
  listen(port: number, host?: string): Promise<void>;
  close(): Promise<void>;
  readonly server: SMTPServer;
}

/**
 * Hard cap on one accepted message, in bytes. This is a PUBLIC, unauthenticated port 25 listener and
 * `onData` buffers the message in memory to parse it, so without a cap a single sender can stream
 * until the container is OOM-killed — a one-line remote denial of service against the MX. 40 MB is
 * comfortably above what real mail carries (Gmail's own limit is 25 MB, and MIME base64 inflates it
 * by ~1.35×) and small enough that even `maxClients` concurrent oversized sessions cannot exhaust the
 * box. Advertised via the SIZE extension too, so a well-behaved MTA declines before it sends.
 */
export const DEFAULT_MAX_MESSAGE_BYTES = 40 * 1024 * 1024;

/**
 * Hard cap on concurrent SMTP sessions. Each one can hold up to DEFAULT_MAX_MESSAGE_BYTES in flight,
 * so this bounds the daemon's worst-case memory. Beyond it, smtp-server answers 421 and the sending
 * MTA retries — the correct back-pressure signal for mail.
 */
export const DEFAULT_MAX_CLIENTS = 50;

/** Error carrying the SMTP reply code smtp-server should send back for a failed DATA. */
class SmtpReplyError extends Error {
  constructor(
    message: string,
    readonly responseCode: number,
  ) {
    super(message);
  }
}

/**
 * Create (but do not start) the SMTP ingest daemon. Bind it with `listen(25)` behind a public MX.
 * `onError` receives per-message ingest failures so the caller can log/alert; the SMTP session is
 * still failed with a 451 so the sending MTA retries. `onProcessed` receives every successfully
 * ingested message's outcome — the one place a deployment can log what happened to each message
 * (disposition, withheld or delivered, and to whom); without it, accepted-then-withheld mail
 * vanishes with no operational trace.
 */
export function createSmtpIngestServer(
  deps: IngestDeps,
  opts: {
    banner?: string;
    onError?: (err: unknown) => void;
    onProcessed?: (result: IngestResult) => void;
    /** Per-message byte cap (see {@link DEFAULT_MAX_MESSAGE_BYTES}). */
    maxMessageBytes?: number;
    /** Concurrent-session cap (see {@link DEFAULT_MAX_CLIENTS}). */
    maxClients?: number;
    /**
     * Server-level socket failures (a peer resetting mid-session, a TLS handshake error). `ws` and
     * `net` both emit these on the SERVER object, and an `error` event with no listener is an
     * uncaught exception — i.e. the whole MX process dies because one sender dropped its TCP
     * connection. Wiring a listener is what makes those survivable.
     */
    onServerError?: (err: unknown) => void;
  } = {},
): SmtpIngestServer {
  const maxMessageBytes = opts.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES;
  const server = new SMTPServer({
    authOptional: true,
    banner: opts.banner ?? 'email-platform inbound',
    size: maxMessageBytes,
    maxClients: opts.maxClients ?? DEFAULT_MAX_CLIENTS,
    // Explicit rather than inherited: a half-open session must not pin a client slot indefinitely.
    socketTimeout: 60_000,
    closeTimeout: 30_000,
    onData(stream, session, callback) {
      const chunks: Buffer[] = [];
      let bytes = 0;
      let oversize = false;
      stream.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        // smtp-server's `size` only FLAGS an oversized message (`stream.sizeExceeded`) — it keeps
        // emitting every byte. Dropping what we have already buffered and refusing to buffer more is
        // what actually bounds memory; the session is failed at `end`.
        if (bytes > maxMessageBytes) {
          if (!oversize) chunks.length = 0;
          oversize = true;
          return;
        }
        chunks.push(chunk);
      });
      stream.on('end', () => {
        if (oversize || stream.sizeExceeded) {
          // 552 is permanent: retrying an oversized message would only waste both sides' bandwidth.
          // smtp-server writes `<responseCode> <message>`, so the message must NOT repeat the code.
          callback(new SmtpReplyError(`message exceeds the ${maxMessageBytes}-byte limit`, 552));
          return;
        }
        const raw = Buffer.concat(chunks);
        const mailFrom = session.envelope.mailFrom ? session.envelope.mailFrom.address : undefined;
        const rcptTo = (session.envelope.rcptTo ?? [])
          .map((r) => r.address)
          .filter((a): a is string => Boolean(a));
        ingestRaw(deps, raw, {
          remoteAddress: session.remoteAddress,
          ...(mailFrom ? { mailFrom } : {}),
          ...(rcptTo.length ? { rcptTo } : {}),
        })
          .then((result) => {
            opts.onProcessed?.(result);
            callback();
          })
          .catch((err) => {
            opts.onError?.(err);
            callback(new Error('451 temporary failure, please retry'));
          });
      });
      stream.on('error', (err) => {
        opts.onError?.(err);
        callback(new Error('451 stream error, please retry'));
      });
    },
  });

  // Without this listener a server-level socket error is an UNCAUGHT EXCEPTION that kills the daemon.
  // `onServerError` takes precedence, falling back to the general `onError` for callers that only
  // wired one hook — never both, or every socket reset would be reported twice.
  server.on('error', (err) => {
    (opts.onServerError ?? opts.onError)?.(err);
  });

  return {
    server,
    listen: (port, host) =>
      new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.removeListener('error', reject);
          resolve();
        });
      }),
    close: () => new Promise<void>((resolve) => server.close(resolve)),
  };
}
