import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import { createPop3Server, type Pop3Server } from '../../src/adapters/inbound/pop3-server';
import { ensureSelfSignedCert } from '../../src/adapters/inbound/tls-material';
import {
  InMemoryAuthenticator,
  InMemoryMaildropLocks,
  InMemoryMailStore,
} from '../../src/adapters/outbound/in-memory';

/** Tiny buffered POP3 test client: read single lines or dot-terminated multi-line blocks. */
class TestClient {
  private buffer = '';
  private waiters: Array<() => void> = [];

  constructor(private readonly socket: Socket) {
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      this.buffer += chunk;
      for (const w of this.waiters.splice(0)) w();
    });
  }

  private async waitFor(predicate: () => boolean): Promise<void> {
    const deadline = Date.now() + 5000;
    while (!predicate()) {
      if (Date.now() > deadline) throw new Error(`timeout; buffer=${JSON.stringify(this.buffer)}`);
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 50);
        this.waiters.push(() => {
          clearTimeout(t);
          resolve();
        });
      });
    }
  }

  async line(): Promise<string> {
    await this.waitFor(() => this.buffer.includes('\r\n'));
    const idx = this.buffer.indexOf('\r\n');
    const line = this.buffer.slice(0, idx);
    this.buffer = this.buffer.slice(idx + 2);
    return line;
  }

  async multiline(): Promise<string[]> {
    await this.waitFor(() => this.buffer.includes('\r\n.\r\n') || this.buffer.startsWith('-ERR'));
    if (this.buffer.startsWith('-ERR')) return [await this.line()];
    const idx = this.buffer.indexOf('\r\n.\r\n');
    const block = this.buffer.slice(0, idx);
    this.buffer = this.buffer.slice(idx + 5);
    return block.split('\r\n');
  }

  send(line: string): void {
    this.socket.write(`${line}\r\n`);
  }

  end(): void {
    this.socket.destroy();
  }
}

function fixtureDeps() {
  const store = new InMemoryMailStore().seed('alice@acme.com', [
    { id: 'msg-1', raw: 'Subject: one\r\n\r\nfirst' },
    { id: 'msg-2', raw: 'Subject: two\r\n\r\n.leading dot' },
  ]);
  const auth = new InMemoryAuthenticator().add('alice@acme.com', 'pw', 'alice@acme.com');
  return { store, auth, locks: new InMemoryMaildropLocks() };
}

describe('createPop3Server (transport)', () => {
  const servers: Pop3Server[] = [];
  const clients: TestClient[] = [];

  afterEach(async () => {
    for (const c of clients.splice(0)) c.end();
    for (const s of servers.splice(0)) await s.close().catch(() => undefined);
  });

  async function start(opts: Parameters<typeof createPop3Server>[1] = {}): Promise<Pop3Server> {
    const server = createPop3Server(fixtureDeps(), { authFailDelayMs: 1, ...opts });
    await server.listen(0, '127.0.0.1');
    servers.push(server);
    return server;
  }

  function plainClient(server: Pop3Server): TestClient {
    const port = server.address()?.port as number;
    const client = new TestClient(netConnect(port, '127.0.0.1'));
    clients.push(client);
    return client;
  }

  it('serves a full plaintext session end to end', async () => {
    const server = await start();
    const c = plainClient(server);
    expect(await c.line()).toContain('+OK');

    c.send('CAPA');
    expect(await c.multiline()).toContain('UIDL');

    c.send('USER alice@acme.com');
    expect(await c.line()).toContain('+OK');
    c.send('PASS pw');
    expect(await c.line()).toContain('2 messages');

    c.send('UIDL');
    const uidl = await c.multiline();
    expect(uidl).toContain('1 msg-1');

    c.send('RETR 2');
    const retr = await c.multiline();
    expect(retr).toContain('..leading dot'); // byte-stuffed on the wire

    c.send('DELE 1');
    expect(await c.line()).toContain('+OK');
    c.send('QUIT');
    expect(await c.line()).toContain('deleted');
  });

  it('processes pipelined commands strictly in order', async () => {
    const server = await start();
    const c = plainClient(server);
    await c.line();
    // All commands in one burst — responses must come back one per command, in order.
    c.send('USER alice@acme.com\r\nPASS pw\r\nSTAT\r\nQUIT');
    expect(await c.line()).toContain('send PASS');
    expect(await c.line()).toContain('2 messages');
    expect(await c.line()).toMatch(/^\+OK 2 /);
    expect(await c.line()).toContain('bye');
  });

  it('tarpits and then blocks repeated auth failures from one address', async () => {
    const server = await start();
    for (let i = 0; i < 8; i += 1) {
      const c = plainClient(server);
      await c.line();
      c.send('USER alice@acme.com');
      await c.line();
      c.send('PASS wrong');
      expect(await c.line()).toContain('[AUTH]');
      c.end();
    }
    const blocked = plainClient(server);
    await blocked.line();
    blocked.send('USER alice@acme.com');
    await blocked.line();
    blocked.send('PASS pw'); // even the RIGHT password is refused while blocked
    expect(await blocked.line()).toContain('too many failed attempts');
  });

  it('drops a connection that sends an overlong line', async () => {
    const server = await start({ maxLineBytes: 64 });
    const c = plainClient(server);
    await c.line();
    c.send('X'.repeat(200));
    expect(await c.line()).toContain('line too long');
  });

  it('terminates TLS when given key material (POP3S)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pop3s-test-'));
    const { material } = await ensureSelfSignedCert(dir);
    const server = createPop3Server(fixtureDeps(), { tls: material, authFailDelayMs: 1 });
    await server.listen(0, '127.0.0.1');
    servers.push(server);
    const port = server.address()?.port as number;
    const socket = tlsConnect({ port, host: '127.0.0.1', rejectUnauthorized: false });
    const c = new TestClient(socket as unknown as Socket);
    clients.push(c);
    expect(await c.line()).toContain('+OK');
    c.send('USER alice@acme.com');
    expect(await c.line()).toContain('+OK');
    c.send('PASS pw');
    expect(await c.line()).toContain('2 messages');
  });
});
