import { createTransport } from 'nodemailer';
import type { OutboundPort, OutboundAttachment } from '../../ports/outbound/ports';
import { CapturingOutbound } from './in-memory';

/** DKIM signing material (the private key half of the key published in the domain's DKIM record). */
export interface DkimSignConfig {
  domainName: string;
  keySelector: string;
  privateKey: string;
}

/**
 * Minimal transport contract (a subset of nodemailer's Transporter) so the relay can be unit-tested
 * with an in-memory fake and never opens a real socket during `pnpm verify`. `dkim` is set PER MESSAGE
 * so each envelope can be signed with its own From-domain key.
 */
export interface MailTransport {
  sendMail(message: {
    from: string;
    to: string;
    cc?: string;
    bcc?: string;
    subject: string;
    text: string;
    html?: string;
    messageId?: string;
    inReplyTo?: string;
    references?: string[];
    attachments?: Array<{
      filename: string;
      content: Buffer;
      contentType: string;
      cid?: string;
    }>;
    dkim?: DkimSignConfig;
  }): Promise<{ messageId?: string }>;
}

export interface SmtpRelayConfig {
  host: string;
  port: number;
  /** true → implicit TLS (465); false → STARTTLS upgrade (587/25). */
  secure: boolean;
  /** Empty for an unauthenticated loopback relay (a local Postfix on 127.0.0.1). */
  user: string;
  pass: string;
}

/**
 * Resolves the DKIM key to sign a given From-domain with. Injected at the composition root (which has
 * access to the per-domain key store) so the mailbox package never depends on identity-directory.
 */
export type DkimResolver = (
  fromDomain: string,
) => Promise<DkimSignConfig | null> | DkimSignConfig | null;

export interface OutboundOptions {
  /** Per-domain DKIM key lookup. Takes precedence over the single env key. */
  dkimResolver?: DkimResolver;
}

const HTML_TAG = /<[a-z][\s\S]*>/i;

function toText(body: string): string {
  return body
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function domainOf(address: string): string {
  return address.split('@').pop()?.trim().toLowerCase() ?? '';
}

/** Format a Message-ID for a header value: wrap in angle brackets unless it already is. */
function wrapMsgId(id: string): string {
  const trimmed = id.trim();
  return /^<.*>$/.test(trimmed) ? trimmed : `<${trimmed}>`;
}

/**
 * Real outbound transport (Doc-1 SYS-MBX-002): hands each released outbox envelope to an SMTP relay
 * (a managed relay, or a local Postfix that queues + delivers direct-to-MX). The mailbox service still
 * owns Sent-folder filing and retry state — this adapter only transmits. Bodies that contain markup are
 * sent as `html` with a stripped `text` alternative. Each message is DKIM-signed with the key for its
 * From-domain (per-domain resolver first, then a domain-matched env fallback) so DMARC aligns for every
 * hosted domain, not just one.
 */
export class SmtpRelayOutbound implements OutboundPort {
  constructor(
    private readonly transport: MailTransport,
    private readonly dkim: { resolver?: DkimResolver; fallback?: DkimSignConfig | null } = {},
  ) {}

  private async dkimFor(fromDomain: string): Promise<DkimSignConfig | undefined> {
    if (this.dkim.resolver) {
      const resolved = await this.dkim.resolver(fromDomain);
      if (resolved) return resolved;
    }
    // Env fallback only when it actually matches the From-domain — never sign one domain with another's key.
    const fb = this.dkim.fallback;
    if (fb && fb.domainName.trim().toLowerCase() === fromDomain) return fb;
    return undefined;
  }

  async send(envelope: {
    from: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    body: string;
    messageId?: string;
    inReplyTo?: string;
    references?: string[];
    attachments?: OutboundAttachment[];
  }): Promise<void> {
    const isHtml = HTML_TAG.test(envelope.body);
    const dkim = await this.dkimFor(domainOf(envelope.from));
    const cc = (envelope.cc ?? []).filter(Boolean);
    const bcc = (envelope.bcc ?? []).filter(Boolean);
    const references = (envelope.references ?? []).filter(Boolean);
    await this.transport.sendMail({
      from: envelope.from,
      to: envelope.to.join(', '),
      // Cc is a visible header; Bcc is delivered via the envelope only (nodemailer keeps it out of headers).
      ...(cc.length ? { cc: cc.join(', ') } : {}),
      ...(bcc.length ? { bcc: bcc.join(', ') } : {}),
      subject: envelope.subject,
      text: isHtml ? toText(envelope.body) : envelope.body,
      ...(isHtml ? { html: envelope.body } : {}),
      // Threading headers so the far side can follow the conversation (nodemailer wraps in <>).
      ...(envelope.messageId ? { messageId: wrapMsgId(envelope.messageId) } : {}),
      ...(envelope.inReplyTo ? { inReplyTo: wrapMsgId(envelope.inReplyTo) } : {}),
      ...(references.length ? { references: references.map(wrapMsgId) } : {}),
      ...(dkim ? { dkim } : {}),
      ...(envelope.attachments?.length
        ? {
            attachments: envelope.attachments.map((a) => ({
              filename: a.filename,
              content: Buffer.from(a.content),
              contentType: a.contentType,
              ...(a.contentId ? { cid: a.contentId } : {}),
            })),
          }
        : {}),
    });
  }
}

/**
 * Read + validate SMTP relay config from the environment. Returns null only when SMTP_HOST is unset.
 * SMTP_USER/SMTP_PASS are OPTIONAL: a loopback relay (a local Postfix on 127.0.0.1) needs no auth, so
 * requiring credentials there would silently fall back to the in-memory capture and drop all mail.
 */
export function readSmtpConfig(
  env: Record<string, string | undefined> = process.env,
): SmtpRelayConfig | null {
  const host = env.SMTP_HOST?.trim();
  if (!host) return null;
  const port = Number(env.SMTP_PORT ?? 587);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid SMTP_PORT: ${env.SMTP_PORT}`);
  }
  const secure = env.SMTP_SECURE === 'true' || port === 465;
  return { host, port, secure, user: env.SMTP_USER?.trim() ?? '', pass: env.SMTP_PASS ?? '' };
}

/** Read the single-domain DKIM signing config from the environment. Returns null when not configured. */
export function readDkimConfig(
  env: Record<string, string | undefined> = process.env,
): DkimSignConfig | null {
  const domainName = env.DKIM_DOMAIN?.trim();
  const keySelector = env.DKIM_SELECTOR?.trim();
  // Support either an inline PEM or a base64-encoded PEM (safer for env transport).
  const raw = env.DKIM_PRIVATE_KEY;
  if (!domainName || !keySelector || !raw) return null;
  const privateKey = raw.includes('BEGIN') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  return { domainName, keySelector, privateKey };
}

/**
 * Composition helper: return a real SMTP relay when `SMTP_HOST` is set (auth used only if
 * SMTP_USER/PASS are present — a loopback Postfix needs none), otherwise fall back to the in-memory
 * `CapturingOutbound`. A per-domain `dkimResolver` may be injected; a domain-matched env key is the
 * fallback. Emits a one-line startup log of the active path so nobody deploys an MTA while mail is
 * silently captured in memory.
 */
export function createOutbound(
  env: Record<string, string | undefined> = process.env,
  opts: OutboundOptions = {},
): OutboundPort {
  const config = readSmtpConfig(env);
  if (!config) {
    // eslint-disable-next-line no-console
    console.warn(
      '[outbound] SMTP_HOST not set — using in-memory CapturingOutbound; mail will NOT be delivered.',
    );
    return new CapturingOutbound();
  }
  const authed = Boolean(config.user && config.pass);
  const transport = createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(authed ? { auth: { user: config.user, pass: config.pass } } : {}),
  });
  // eslint-disable-next-line no-console
  console.info(
    `[outbound] SMTP relay -> ${config.host}:${config.port} (auth=${authed ? 'yes' : 'none/loopback'}, ` +
      `dkim=${opts.dkimResolver ? 'per-domain resolver' : readDkimConfig(env) ? 'env key' : 'none'})`,
  );
  return new SmtpRelayOutbound(transport, {
    resolver: opts.dkimResolver,
    fallback: readDkimConfig(env),
  });
}
