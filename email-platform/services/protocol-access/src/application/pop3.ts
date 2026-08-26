import type {
  Authenticator,
  MaildropLocks,
  MaildropMessage,
  MailStorePort,
} from '../ports/outbound/store';

type Phase = 'authorization' | 'transaction' | 'closed';

/** A maildrop entry frozen at login: RFC 1939 message numbers never shift within a session. */
interface Entry extends MaildropMessage {
  deleted: boolean;
}

export interface Pop3SessionDeps {
  store: MailStorePort;
  auth: Authenticator;
  /** Omitted (tests) → no locking. The daemon shares one lock table across all sessions. */
  locks?: MaildropLocks;
}

/** CAPA is phase-independent; TOP/UIDL/PIPELINING match what the session actually implements. */
const CAPABILITIES = [
  'TOP',
  'USER',
  'UIDL',
  'RESP-CODES',
  'PIPELINING',
  'IMPLEMENTATION threadmail',
];

/** Byte-stuff a message per RFC 1939 §3: any line starting with '.' gets one prepended. */
function dotStuff(lines: readonly string[]): string[] {
  return lines.map((l) => (l.startsWith('.') ? `.${l}` : l));
}

/** Normalize a raw message to CRLF-free lines for multi-line responses. */
function toLines(raw: string): string[] {
  return raw.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
}

/**
 * A socket-free POP3 session (Doc-1 SYS-PROTO-002), RFC 1939-conformant. Drive it line-by-line; it
 * returns the response string (multi-line responses are CRLF-joined and dot-terminated) which the
 * transport adapter writes back followed by CRLF.
 *
 * Semantics locked in here:
 *  - Message numbers are 1-based positions in the LOGIN-TIME snapshot and never renumber; deleted
 *    messages simply become unavailable (RFC 1939 §5, unlike the earlier model which recomputed).
 *  - DELE only marks; QUIT's UPDATE phase flushes the marks durably via `store.deleteMany`.
 *  - RETR/TOP responses are byte-stuffed.
 *  - UIDL exposes the store's stable per-message id.
 *  - PASS acquires the per-maildrop lock; `release()` (called by the transport on socket close,
 *    any path) frees it.
 */
export class Pop3Session {
  private phase: Phase = 'authorization';
  private user = '';
  private mailboxId: string | null = null;
  private entries: Entry[] = [];
  private lockHeld = false;

  constructor(private readonly deps: Pop3SessionDeps) {}

  greeting(): string {
    return '+OK POP3 server ready';
  }

  async command(line: string): Promise<string> {
    // The PASS argument is "the remainder of the line" (RFC 1939 §7) — spaces, tabs and all — so
    // the raw rest is preserved and only non-credential commands tokenize it.
    const start = line.replace(/^\s+/, '');
    const sep = start.search(/\s/);
    const verb = (sep === -1 ? start : start.slice(0, sep)).toUpperCase();
    const rest = sep === -1 ? '' : start.slice(sep + 1);
    const args = rest.split(/\s+/).filter(Boolean);

    // CAPA is valid in both AUTHORIZATION and TRANSACTION (RFC 2449 §5).
    if (verb === 'CAPA' && this.phase !== 'closed') {
      return ['+OK capability list follows', ...CAPABILITIES, '.'].join('\r\n');
    }

    if (this.phase === 'authorization') return this.authorization(verb, args, rest);
    if (this.phase === 'transaction') return this.transaction(verb, args);
    return '-ERR session closed';
  }

  private async authorization(verb: string, args: string[], rest: string): Promise<string> {
    switch (verb) {
      case 'USER':
        this.user = args[0] ?? '';
        return this.user ? '+OK send PASS' : '-ERR USER requires a name';
      case 'PASS': {
        if (!this.user) return '-ERR send USER first';
        const id = await this.deps.auth.verify(this.user, rest);
        if (!id) {
          // RFC 1939: after a failed PASS the client starts over with USER.
          this.user = '';
          return '-ERR [AUTH] invalid credentials';
        }
        if (this.deps.locks && !this.deps.locks.acquire(id)) {
          this.user = '';
          return '-ERR [IN-USE] maildrop already locked by another session';
        }
        this.lockHeld = Boolean(this.deps.locks);
        this.mailboxId = id;
        this.entries = (await this.deps.store.list(id)).map((m) => ({ ...m, deleted: false }));
        this.phase = 'transaction';
        return `+OK maildrop has ${this.entries.length} messages`;
      }
      case 'QUIT':
        this.phase = 'closed';
        return '+OK bye';
      case 'NOOP':
        return '+OK';
      default:
        return '-ERR command not allowed in AUTHORIZATION';
    }
  }

  private async transaction(verb: string, args: string[]): Promise<string> {
    const live = this.entries.filter((e) => !e.deleted);
    switch (verb) {
      case 'STAT': {
        const size = live.reduce((s, e) => s + e.sizeBytes, 0);
        return `+OK ${live.length} ${size}`;
      }
      case 'LIST': {
        if (args[0] !== undefined) {
          const e = this.numbered(args[0]);
          return typeof e === 'string' ? e : `+OK ${this.numberOf(e)} ${e.sizeBytes}`;
        }
        return [
          `+OK ${live.length} messages`,
          ...live.map((e) => `${this.numberOf(e)} ${e.sizeBytes}`),
          '.',
        ].join('\r\n');
      }
      case 'UIDL': {
        if (args[0] !== undefined) {
          const e = this.numbered(args[0]);
          return typeof e === 'string' ? e : `+OK ${this.numberOf(e)} ${e.id}`;
        }
        return ['+OK', ...live.map((e) => `${this.numberOf(e)} ${e.id}`), '.'].join('\r\n');
      }
      case 'RETR': {
        const e = this.numbered(args[0]);
        if (typeof e === 'string') return e;
        const raw = await this.deps.store.fetch(this.mailboxId as string, e.id);
        if (raw === null) return '-ERR no such message';
        return [`+OK message follows`, ...dotStuff(toLines(raw)), '.'].join('\r\n');
      }
      case 'TOP': {
        const e = this.numbered(args[0]);
        if (typeof e === 'string') return e;
        const n = Number(args[1]);
        if (!Number.isInteger(n) || n < 0) return '-ERR TOP requires a non-negative line count';
        const raw = await this.deps.store.fetch(this.mailboxId as string, e.id);
        if (raw === null) return '-ERR no such message';
        const lines = toLines(raw);
        const blank = lines.indexOf('');
        const headers = blank === -1 ? lines : lines.slice(0, blank);
        const body = blank === -1 ? [] : lines.slice(blank + 1, blank + 1 + n);
        return ['+OK top of message follows', ...dotStuff([...headers, '', ...body]), '.'].join(
          '\r\n',
        );
      }
      case 'DELE': {
        const e = this.numbered(args[0]);
        if (typeof e === 'string') return e;
        e.deleted = true;
        return `+OK message ${this.numberOf(e)} deleted`;
      }
      case 'RSET':
        for (const e of this.entries) e.deleted = false;
        return '+OK';
      case 'NOOP':
        return '+OK';
      case 'QUIT': {
        this.phase = 'closed';
        const marked = this.entries.filter((e) => e.deleted).map((e) => e.id);
        if (marked.length === 0) return '+OK bye';
        try {
          // UPDATE phase (RFC 1939 §6): flush the deletion marks durably before saying goodbye.
          await this.deps.store.deleteMany(this.mailboxId as string, marked);
          return `+OK ${marked.length} messages deleted, bye`;
        } catch {
          return '-ERR some deleted messages were kept, bye';
        }
      }
      default:
        return '-ERR unknown command';
    }
  }

  /** Resolve a client-supplied message number to its snapshot entry, or an -ERR response. */
  private numbered(arg: string | undefined): Entry | string {
    const n = Number(arg);
    if (!Number.isInteger(n) || n < 1) return '-ERR bad message number';
    const e = this.entries[n - 1];
    if (!e) return '-ERR no such message';
    if (e.deleted) return '-ERR message deleted';
    return e;
  }

  private numberOf(e: Entry): number {
    return this.entries.indexOf(e) + 1;
  }

  isClosed(): boolean {
    return this.phase === 'closed';
  }

  /**
   * Free the maildrop lock. The transport MUST call this when the connection ends — QUIT, abort,
   * timeout, or error — so an abandoned session never wedges the maildrop. Idempotent.
   */
  release(): void {
    if (this.lockHeld && this.mailboxId) {
      this.deps.locks?.release(this.mailboxId);
      this.lockHeld = false;
    }
  }
}
