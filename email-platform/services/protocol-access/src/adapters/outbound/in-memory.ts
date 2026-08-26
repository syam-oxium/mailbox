import type {
  Authenticator,
  MaildropLocks,
  MaildropMessage,
  MailStorePort,
  ParsedSubmission,
  SubmitPort,
} from '../../ports/outbound/store';

/** A seeded message: the raw RFC 822 text is the source of truth, sizes derive from it. */
export interface SeededMessage {
  id: string;
  raw: string;
}

export class InMemoryMailStore implements MailStorePort {
  private readonly byMailbox = new Map<string, SeededMessage[]>();

  seed(mailboxId: string, messages: SeededMessage[]): this {
    this.byMailbox.set(mailboxId, [...messages]);
    return this;
  }

  async list(mailboxId: string): Promise<MaildropMessage[]> {
    return (this.byMailbox.get(mailboxId) ?? []).map((m) => ({
      id: m.id,
      sizeBytes: Buffer.byteLength(m.raw),
    }));
  }

  async fetch(mailboxId: string, id: string): Promise<string | null> {
    return (this.byMailbox.get(mailboxId) ?? []).find((m) => m.id === id)?.raw ?? null;
  }

  async deleteMany(mailboxId: string, ids: readonly string[]): Promise<number> {
    const existing = this.byMailbox.get(mailboxId) ?? [];
    const drop = new Set(ids);
    const kept = existing.filter((m) => !drop.has(m.id));
    this.byMailbox.set(mailboxId, kept);
    return existing.length - kept.length;
  }
}

export class InMemoryAuthenticator implements Authenticator {
  private readonly creds = new Map<string, { pass: string; mailboxId: string }>();

  add(user: string, pass: string, mailboxId: string): this {
    this.creds.set(user.toLowerCase(), { pass, mailboxId });
    return this;
  }

  async verify(user: string, pass: string): Promise<string | null> {
    const c = this.creds.get(user.trim().toLowerCase());
    return c && c.pass === pass ? c.mailboxId : null;
  }
}

/** One lock per maildrop, in process memory — the daemon's single-process reality. */
export class InMemoryMaildropLocks implements MaildropLocks {
  private readonly held = new Set<string>();

  acquire(mailboxId: string): boolean {
    if (this.held.has(mailboxId)) return false;
    this.held.add(mailboxId);
    return true;
  }

  release(mailboxId: string): void {
    this.held.delete(mailboxId);
  }
}

/** Records submissions for assertions; optionally fails with a supplied error. */
export class CapturingSubmitPort implements SubmitPort {
  readonly submissions: ParsedSubmission[] = [];
  failWith: Error | null = null;

  async submit(mail: ParsedSubmission): Promise<void> {
    if (this.failWith) throw this.failWith;
    this.submissions.push(mail);
  }
}
