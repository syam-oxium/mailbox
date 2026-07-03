import type { Authenticator, MailStorePort, StoredMessage } from '../ports/outbound/store';

type Phase = 'authorization' | 'transaction' | 'closed';

/**
 * A minimal, socket-free POP3 session (Doc-1 SYS-PROTO-002). Drive it line-by-line; it returns the
 * response string the transport adapter would write back. Supports USER/PASS/STAT/LIST/RETR/DELE/
 * RSET/QUIT — enough to model retrieval semantics and exercise them in tests.
 */
export class Pop3Session {
  private phase: Phase = 'authorization';
  private user = '';
  private mailboxId: string | null = null;
  private messages: StoredMessage[] = [];
  private deleted = new Set<number>();

  constructor(
    private readonly store: MailStorePort,
    private readonly auth: Authenticator,
  ) {}

  greeting(): string {
    return '+OK POP3 server ready';
  }

  async command(line: string): Promise<string> {
    const [rawVerb, ...args] = line.trim().split(/\s+/);
    const verb = (rawVerb ?? '').toUpperCase();

    if (this.phase === 'authorization') {
      if (verb === 'USER') {
        this.user = args[0] ?? '';
        return '+OK';
      }
      if (verb === 'PASS') {
        const id = await this.auth.verify(this.user, args[0] ?? '');
        if (!id) return '-ERR invalid credentials';
        this.mailboxId = id;
        this.messages = await this.store.list(id);
        this.phase = 'transaction';
        return `+OK mailbox ready, ${this.messages.length} messages`;
      }
      if (verb === 'QUIT') {
        this.phase = 'closed';
        return '+OK bye';
      }
      return '-ERR command not allowed in AUTHORIZATION';
    }

    if (this.phase === 'transaction') {
      const live = this.messages.filter((m) => !this.deleted.has(m.uid));
      switch (verb) {
        case 'STAT': {
          const size = live.reduce((s, m) => s + m.sizeBytes, 0);
          return `+OK ${live.length} ${size}`;
        }
        case 'LIST':
          return [
            `+OK ${live.length} messages`,
            ...live.map((m, i) => `${i + 1} ${m.sizeBytes}`),
            '.',
          ].join('\r\n');
        case 'RETR': {
          const idx = Number(args[0]) - 1;
          const msg = live[idx];
          if (!msg) return '-ERR no such message';
          return `+OK ${msg.sizeBytes} octets\r\n${msg.raw}\r\n.`;
        }
        case 'DELE': {
          const idx = Number(args[0]) - 1;
          const msg = live[idx];
          if (!msg) return '-ERR no such message';
          this.deleted.add(msg.uid);
          return '+OK marked for deletion';
        }
        case 'RSET':
          this.deleted.clear();
          return '+OK';
        case 'QUIT':
          this.phase = 'closed';
          return `+OK ${this.deleted.size} messages deleted, bye`;
        default:
          return '-ERR unknown command';
      }
    }

    return '-ERR session closed';
  }

  isClosed(): boolean {
    return this.phase === 'closed';
  }
}
