import { createServer as createNetServer, type Server, type Socket } from 'node:net';
import { createServer as createTlsServer, type Server as TlsServer } from 'node:tls';
import { Pop3Session, type Pop3SessionDeps } from '../../application/pop3';
import { AuthThrottle, sleep } from './auth-throttle';

export interface TlsMaterial {
  key: string | Buffer;
  cert: string | Buffer;
}

export interface Pop3ConnectionInfo {
  remoteAddress: string;
}

export interface Pop3ServerOptions {
  /** TLS key/cert → a POP3S (implicit-TLS) listener. Absent → plaintext, for dev/tests ONLY. */
  tls?: TlsMaterial;
  banner?: string;
  /** Drop connections idle this long (default 10 min — RFC 1939 §3 requires at least that). */
  idleTimeoutMs?: number;
  maxLineBytes?: number;
  maxConnections?: number;
  /** Base tarpit after a failed PASS; grows with consecutive failures from the same address. */
  authFailDelayMs?: number;
  onConnection?: (info: Pop3ConnectionInfo) => void;
  onConnectionClosed?: (info: Pop3ConnectionInfo & { commands: number }) => void;
  onError?: (err: unknown) => void;
}

export interface Pop3Server {
  listen(port: number, host?: string): Promise<void>;
  close(): Promise<void>;
  /** Swap the TLS certificate in place (Let's Encrypt renewal) without dropping the listener. */
  updateTls(material: TlsMaterial): void;
  address(): { port: number } | null;
  readonly server: Server;
}

/**
 * The POP3 transport: a line-driven TCP/TLS server around `Pop3Session` (which stays socket-free).
 * One session per connection; commands are processed strictly in order (which is what makes the
 * advertised PIPELINING capability safe); the per-maildrop lock is released on EVERY close path.
 */
export function createPop3Server(deps: Pop3SessionDeps, opts: Pop3ServerOptions = {}): Pop3Server {
  const idleTimeoutMs = opts.idleTimeoutMs ?? 10 * 60_000;
  const maxLineBytes = opts.maxLineBytes ?? 2048;
  const maxConnections = opts.maxConnections ?? 200;
  // Backpressure: pause reading past this many queued-but-unprocessed commands (a client may
  // legitimately pipeline a handful; hundreds means someone is flooding while a RETR is slow).
  const PAUSE_ABOVE = 32;
  const RESUME_BELOW = 8;
  const throttle = new AuthThrottle(opts.authFailDelayMs ?? 750);
  let connections = 0;

  const onSocket = (socket: Socket): void => {
    const remoteAddress = socket.remoteAddress ?? 'unknown';
    if (connections >= maxConnections) {
      socket.end('-ERR [SYS/TEMP] too many connections\r\n');
      return;
    }
    connections += 1;
    opts.onConnection?.({ remoteAddress });

    const session = new Pop3Session(deps);
    let buffer = Buffer.alloc(0);
    let pending: string[] = [];
    let processing = false;
    let commands = 0;

    const write = (line: string): Promise<void> =>
      new Promise((resolve) => {
        if (socket.destroyed) return resolve();
        const flushed = socket.write(`${line}\r\n`);
        if (flushed) return resolve();
        socket.once('drain', resolve);
      });

    const finish = (): void => {
      socket.end();
    };

    const handleLine = async (line: string): Promise<void> => {
      commands += 1;
      const verb = line.trim().split(/\s+/)[0]?.toUpperCase() ?? '';
      if (verb === 'PASS' && throttle.blocked(remoteAddress)) {
        await write('-ERR [AUTH] too many failed attempts — try again later');
        return finish();
      }
      let response: string;
      try {
        response = await session.command(line);
      } catch (err) {
        opts.onError?.(err);
        await write('-ERR [SYS/TEMP] internal error');
        return finish();
      }
      if (verb === 'PASS') {
        if (response.startsWith('-ERR')) await sleep(throttle.failed(remoteAddress));
        else throttle.succeeded(remoteAddress);
      }
      await write(response);
      if (session.isClosed()) finish();
    };

    const pump = async (): Promise<void> => {
      if (processing) return;
      processing = true;
      try {
        while (pending.length > 0 && !socket.destroyed && !session.isClosed()) {
          const line = pending.shift() as string;
          await handleLine(line);
          if (socket.isPaused() && pending.length < RESUME_BELOW) socket.resume();
        }
      } finally {
        processing = false;
      }
    };

    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length > maxLineBytes && !buffer.includes(0x0a)) {
        socket.write('-ERR line too long\r\n');
        socket.destroy();
        return;
      }
      let nl: number;
      while ((nl = buffer.indexOf(0x0a)) !== -1) {
        const rawLine = buffer.subarray(0, nl);
        buffer = buffer.subarray(nl + 1);
        if (rawLine.length > maxLineBytes) {
          socket.write('-ERR line too long\r\n');
          socket.destroy();
          return;
        }
        const line = rawLine.toString('utf8').replace(/\r$/, '');
        pending.push(line);
      }
      // Backpressure: stop reading while a flood of pipelined commands is queued; pump resumes.
      if (pending.length > PAUSE_ABOVE) socket.pause();
      void pump().catch((err) => {
        opts.onError?.(err);
        socket.destroy();
      });
    });

    // RFC 1939 §3: on autologout the server closes WITHOUT a response (and without UPDATE).
    socket.setTimeout(idleTimeoutMs, () => {
      socket.destroy();
    });

    socket.on('error', (err) => {
      opts.onError?.(err);
      socket.destroy();
    });

    socket.on('close', () => {
      connections -= 1;
      pending = [];
      // The one place the maildrop lock is guaranteed to be freed, whatever ended the connection.
      session.release();
      opts.onConnectionClosed?.({ remoteAddress, commands });
    });

    // No angle-bracketed suffix: <...> in a POP3 greeting advertises APOP, which we don't support.
    void write(opts.banner ? `+OK ${opts.banner} POP3 server ready` : session.greeting());
  };

  const server: Server = opts.tls
    ? createTlsServer({ key: opts.tls.key, cert: opts.tls.cert }, onSocket)
    : createNetServer(onSocket);

  if (opts.tls) {
    server.on('tlsClientError', (err: Error) => opts.onError?.(err));
  }
  // A persistent handler: accept-time errors (EMFILE, aborted handshakes) must never become an
  // unhandled 'error' event that kills the whole daemon.
  server.on('error', (err: Error) => opts.onError?.(err));

  return {
    server,
    listen(port: number, host = '0.0.0.0'): Promise<void> {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.removeListener('error', reject);
          resolve();
        });
      });
    },
    close(): Promise<void> {
      return new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
    updateTls(material: TlsMaterial): void {
      if (!opts.tls) return;
      (server as TlsServer).setSecureContext({ key: material.key, cert: material.cert });
    },
    address(): { port: number } | null {
      const addr = server.address();
      return addr && typeof addr === 'object' ? { port: addr.port } : null;
    },
  };
}
