import type { Authenticator, MailStorePort, StoredMessage } from '../../ports/outbound/store';

export class InMemoryMailStore implements MailStorePort {
  private readonly byMailbox = new Map<string, StoredMessage[]>();
  seed(mailboxId: string, messages: StoredMessage[]): this {
    this.byMailbox.set(mailboxId, messages);
    return this;
  }
  async list(mailboxId: string): Promise<StoredMessage[]> {
    return [...(this.byMailbox.get(mailboxId) ?? [])];
  }
}

export class InMemoryAuthenticator implements Authenticator {
  private readonly creds = new Map<string, { pass: string; mailboxId: string }>();
  add(user: string, pass: string, mailboxId: string): this {
    this.creds.set(user.toLowerCase(), { pass, mailboxId });
    return this;
  }
  async verify(user: string, pass: string): Promise<string | null> {
    const c = this.creds.get(user.toLowerCase());
    return c && c.pass === pass ? c.mailboxId : null;
  }
}
