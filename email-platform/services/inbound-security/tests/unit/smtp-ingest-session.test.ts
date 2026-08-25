import { describe, it, expect, vi } from 'vitest';
import { createConnection, type Socket } from 'node:net';
import {
  createSmtpIngestServer,
  type DeliverableMessage,
  type IngestDeps,
  type IngestResult,
} from '../../src/index';

/**
 * Session-level coverage for the SMTP server wiring: the envelope (RCPT TO) must reach delivery —
 * not just the parsed To header — and every ingested message must surface through `onProcessed`.
 * Exercises a real socket against an ephemeral port; everything stays on 127.0.0.1.
 */

const RAW = [
  'From: Ada <ada@partner.com>',
  'To: header-only@acme.com',
  'Subject: Report',
  'Message-ID: <m1@partner.com>',
  '',
  'Body text',
  '',
].join('\r\n');

function fakeDeps() {
  const delivered: DeliverableMessage[] = [];
  const deps: IngestDeps = {
    inbound: {
      async process() {
        return {
          disposition: 'deliver' as const,
          pipeline: { disposition: 'deliver' as const, spamScore: 0, stages: [] },
        };
      },
    },
    deliver: async (m) => {
      delivered.push(m);
    },
    ids: { next: () => 'inb-1' },
  };
  return { deps, delivered };
}

/** Minimal SMTP client: sends a command, awaits the final (non-continuation) reply line. */
function smtpClient(socket: Socket) {
  const received: string[] = [];
  const waiters: Array<(line: string) => void> = [];
  let buffer = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buffer += chunk;
    let idx: number;
    while ((idx = buffer.indexOf('\r\n')) !== -1) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      if (!/^\d{3}-/.test(line)) {
        const waiter = waiters.shift();
        if (waiter) waiter(line);
        else received.push(line);
      }
    }
  });
  const nextReply = (): Promise<string> =>
    new Promise((resolve, reject) => {
      const queued = received.shift();
      if (queued !== undefined) return resolve(queued);
      const timer = setTimeout(() => reject(new Error('timed out waiting for SMTP reply')), 5000);
      waiters.push((line) => {
        clearTimeout(timer);
        resolve(line);
      });
    });
  const send = (cmd: string): Promise<string> => {
    socket.write(`${cmd}\r\n`);
    return nextReply();
  };
  return { nextReply, send };
}

describe('createSmtpIngestServer (full SMTP session)', () => {
  it('delivers to the envelope recipients (deduplicated), not the To header, and reports via onProcessed', async () => {
    const { deps, delivered } = fakeDeps();
    const processed: IngestResult[] = [];
    const srv = createSmtpIngestServer(deps, { onProcessed: (r) => processed.push(r) });
    await srv.listen(0, '127.0.0.1');
    const address = srv.server.server.address();
    if (address === null || typeof address === 'string') throw new Error('no bound port');

    const socket = createConnection(address.port, '127.0.0.1');
    try {
      const client = smtpClient(socket);
      expect(await client.nextReply()).toMatch(/^220/);
      expect(await client.send('EHLO test.local')).toMatch(/^250/);
      expect(await client.send('MAIL FROM:<ada@partner.com>')).toMatch(/^250/);
      // The envelope names a recipient absent from the headers (Bcc-style), twice with different
      // case — delivery must follow the envelope, once.
      expect(await client.send('RCPT TO:<bcc-target@acme.com>')).toMatch(/^250/);
      expect(await client.send('RCPT TO:<BCC-TARGET@acme.com>')).toMatch(/^250/);
      expect(await client.send('DATA')).toMatch(/^354/);
      expect(await client.send(`${RAW}\r\n.`)).toMatch(/^250/);
      expect(await client.send('QUIT')).toMatch(/^221/);
    } finally {
      socket.destroy();
      await srv.close();
    }

    expect(delivered).toHaveLength(1);
    // Exactly one recipient survives the duplicate RCPT TO (smtp-server keeps the last spelling,
    // and ingestRaw dedupes case-insensitively for callers that hand duplicates through).
    expect(delivered[0]?.to.map((a) => a.toLowerCase())).toEqual(['bcc-target@acme.com']);
    expect(processed).toHaveLength(1);
    expect(processed[0]).toMatchObject({
      disposition: 'deliver',
      delivered: true,
      from: 'ada@partner.com',
      messageId: 'm1@partner.com',
    });
    expect(processed[0]?.recipients.map((a) => a.toLowerCase())).toEqual(['bcc-target@acme.com']);
  });
});

describe('createSmtpIngestServer (connection-level trace)', () => {
  it('reports a connection that gives up before DATA — the case onProcessed cannot see', async () => {
    const { deps } = fakeDeps();
    const processed: IngestResult[] = [];
    const connections: string[] = [];
    const closed: { id: string; receivedData: boolean }[] = [];
    const srv = createSmtpIngestServer(deps, {
      onProcessed: (r) => processed.push(r),
      onConnection: (c) => connections.push(c.remoteAddress),
      onConnectionClosed: (c) => closed.push({ id: c.id, receivedData: c.receivedData }),
    });
    await srv.listen(0, '127.0.0.1');
    const address = srv.server.server.address();
    if (address === null || typeof address === 'string') throw new Error('no bound port');

    const socket = createConnection(address.port, '127.0.0.1');
    try {
      const client = smtpClient(socket);
      expect(await client.nextReply()).toMatch(/^220/);
      expect(await client.send('EHLO gives-up.example')).toMatch(/^250/);
      expect(await client.send('MAIL FROM:<someone@partner.com>')).toMatch(/^250/);
      // Walk away without DATA, exactly as a sender that dislikes something would.
      expect(await client.send('QUIT')).toMatch(/^221/);
    } finally {
      socket.destroy();
    }
    // onClose fires asynchronously once the socket tears down.
    await vi.waitFor(() => expect(closed).toHaveLength(1));
    await srv.close();

    expect(connections).toHaveLength(1);
    // The whole point: nothing was ingested, yet the abandoned connection is still visible.
    expect(processed).toHaveLength(0);
    expect(closed[0]?.receivedData).toBe(false);
  });
});
