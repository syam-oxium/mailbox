import {
  SubmissionRejectedError,
  type Authenticator,
  type MaildropMessage,
  type MailStorePort,
  type ParsedSubmission,
  type SubmitPort,
} from '../../ports/outbound/store';

export interface WebmailGatewayConfig {
  /** Webmail origin, e.g. http://webmail:3000 — the /api/protocol/* endpoints live there. */
  baseUrl: string;
  /** Shared secret for the x-protocol-secret header (PROTOCOL_SECRET, falling back to INBOUND_SECRET). */
  secret: string;
  timeoutMs?: number;
}

/**
 * The daemon's ONLY store: webmail is the sole mailbox writer (and the only process that can
 * synthesize RFC 822 text from stored messages + the blob store), so every port call becomes a
 * secret-gated POST to webmail — the same pattern the :25 inbound daemon uses for delivery. The
 * daemon itself mounts no volume and holds no durable state.
 */
export class WebmailGateway implements MailStorePort, Authenticator, SubmitPort {
  constructor(private readonly config: WebmailGatewayConfig) {}

  private async post(path: string, payload: unknown): Promise<Response> {
    const res = await fetch(`${this.config.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-protocol-secret': this.config.secret },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 30_000),
    });
    return res;
  }

  private async postOk(path: string, payload: unknown): Promise<unknown> {
    const res = await this.post(path, payload);
    if (!res.ok) {
      throw new Error(`webmail ${path} failed: ${res.status} ${await res.text().catch(() => '')}`);
    }
    return res.json();
  }

  async verify(user: string, pass: string): Promise<string | null> {
    const body = (await this.postOk('/api/protocol/auth', { user, pass })) as {
      ok?: boolean;
      email?: string;
    };
    return body.ok && typeof body.email === 'string' ? body.email : null;
  }

  async list(mailboxId: string): Promise<MaildropMessage[]> {
    const body = (await this.postOk('/api/protocol/pop3/list', { email: mailboxId })) as {
      messages?: Array<{ id?: unknown; sizeBytes?: unknown }>;
    };
    return (body.messages ?? [])
      .filter((m) => typeof m.id === 'string' && typeof m.sizeBytes === 'number')
      .map((m) => ({ id: m.id as string, sizeBytes: m.sizeBytes as number }));
  }

  async fetch(mailboxId: string, id: string): Promise<string | null> {
    const body = (await this.postOk('/api/protocol/pop3/message', { email: mailboxId, id })) as {
      raw?: string | null;
    };
    return typeof body.raw === 'string' ? Buffer.from(body.raw, 'base64').toString('utf8') : null;
  }

  async deleteMany(mailboxId: string, ids: readonly string[]): Promise<number> {
    const body = (await this.postOk('/api/protocol/pop3/delete', {
      email: mailboxId,
      ids: [...ids],
    })) as { deleted?: number };
    return body.deleted ?? 0;
  }

  async submit(mail: ParsedSubmission): Promise<void> {
    const res = await this.post('/api/protocol/submit', mail);
    if (res.ok) return;
    const text = await res.text().catch(() => '');
    // 4xx = webmail rejected the submission permanently (validation/size/policy) → SMTP 5xx, no
    // retries. Everything else (auth misconfig, webmail down) → temporary, the client retries.
    if (res.status >= 400 && res.status < 500 && res.status !== 401) {
      throw new SubmissionRejectedError(text || 'submission rejected');
    }
    throw new Error(`webmail submit failed: ${res.status} ${text}`);
  }
}
