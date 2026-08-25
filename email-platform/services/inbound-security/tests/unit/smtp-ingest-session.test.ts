import { describe, it, expect } from 'vitest';
import { createConnection, type Socket } from 'node:net';
import {
  createSmtpIngestServer,
  DEFAULT_MAX_MESSAGE_BYTES,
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

  it('advertises a SIZE limit so a sending MTA can decline before it transmits', async () => {
    const { deps } = fakeDeps();
    const srv = createSmtpIngestServer(deps, { maxMessageBytes: 4096 });
    await srv.listen(0, '127.0.0.1');
    const address = srv.server.server.address();
    if (address === null || typeof address === 'string') throw new Error('no bound port');

    const socket = createConnection(address.port, '127.0.0.1');
    const raw: string[] = [];
    try {
      // Collect the wire bytes alongside the line-oriented client: the SIZE capability arrives as a
      // `250-` continuation line, which the client helper deliberately skips.
      socket.on('data', (chunk) => raw.push(String(chunk)));
      const client = smtpClient(socket);
      expect(await client.nextReply()).toMatch(/^220/);
      expect(await client.send('EHLO test.local')).toMatch(/^250/);
      expect(await client.send('QUIT')).toMatch(/^221/);
    } finally {
      socket.destroy();
      await srv.close();
    }
    expect(raw.join('')).toContain('SIZE 4096');
  });

  it('refuses an oversized message with a permanent 552 instead of buffering it', async () => {
    const { deps, delivered } = fakeDeps();
    const maxMessageBytes = 2048;
    const srv = createSmtpIngestServer(deps, { maxMessageBytes });
    await srv.listen(0, '127.0.0.1');
    const address = srv.server.server.address();
    if (address === null || typeof address === 'string') throw new Error('no bound port');

    const socket = createConnection(address.port, '127.0.0.1');
    try {
      const client = smtpClient(socket);
      expect(await client.nextReply()).toMatch(/^220/);
      expect(await client.send('EHLO test.local')).toMatch(/^250/);
      expect(await client.send('MAIL FROM:<ada@partner.com>')).toMatch(/^250/);
      expect(await client.send('RCPT TO:<target@acme.com>')).toMatch(/^250/);
      expect(await client.send('DATA')).toMatch(/^354/);
      // Well past the cap: the daemon must stop accumulating and fail the transaction.
      const huge = `Subject: big\r\n\r\n${'x'.repeat(maxMessageBytes * 4)}`;
      // The exact reply matters: smtp-server prefixes the response code itself, so a message that
      // also carried "552" would go out as "552 552 …".
      expect(await client.send(`${huge}\r\n.`)).toBe(
        `552 message exceeds the ${maxMessageBytes}-byte limit`,
      );
      expect(await client.send('QUIT')).toMatch(/^221/);
    } finally {
      socket.destroy();
      await srv.close();
    }
    expect(delivered).toHaveLength(0);
  });

  it('defaults to a bounded per-message size rather than unlimited', () => {
    expect(DEFAULT_MAX_MESSAGE_BYTES).toBeGreaterThan(20 * 1024 * 1024);
    expect(DEFAULT_MAX_MESSAGE_BYTES).toBeLessThan(100 * 1024 * 1024);
  });
});
