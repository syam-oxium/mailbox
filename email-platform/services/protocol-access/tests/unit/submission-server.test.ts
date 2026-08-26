import { createTransport } from 'nodemailer';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createSubmissionServer,
  type SubmissionServer,
} from '../../src/adapters/inbound/submission-server';
import { SubmissionRejectedError } from '../../src/ports/outbound/store';
import { CapturingSubmitPort, InMemoryAuthenticator } from '../../src/adapters/outbound/in-memory';

interface Fixture {
  server: SubmissionServer;
  capture: CapturingSubmitPort;
  port: number;
}

describe('createSubmissionServer (SYS-PROTO-001)', () => {
  const servers: SubmissionServer[] = [];

  afterEach(async () => {
    for (const s of servers.splice(0)) await s.close().catch(() => undefined);
  });

  async function start(
    policyOverrides: Partial<{ cap: number; maxBytes: number }> = {},
  ): Promise<Fixture> {
    const capture = new CapturingSubmitPort();
    const auth = new InMemoryAuthenticator().add('alice@acme.com', 'pw', 'alice@acme.com');
    const server = createSubmissionServer(
      {
        auth,
        submit: capture,
        policy: {
          recipientsPerMessageCap: policyOverrides.cap ?? 10,
          maxMessageBytes: policyOverrides.maxBytes ?? 1024 * 1024,
          enforceFromAlignment: true,
        },
      },
      // Plaintext + insecure auth is the TEST profile only; production always runs real TLS.
      { allowInsecureAuth: true, authFailDelayMs: 1 },
    );
    await server.listen(0, '127.0.0.1');
    servers.push(server);
    const address = server.server.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    return { server, capture, port };
  }

  function client(port: number, auth?: { user: string; pass: string }) {
    return createTransport({
      host: '127.0.0.1',
      port,
      secure: false,
      ignoreTLS: true,
      ...(auth ? { auth } : {}),
    });
  }

  it('accepts an authenticated submission and buckets envelope recipients by header', async () => {
    const { capture, port } = await start();
    const transport = client(port, { user: 'alice@acme.com', pass: 'pw' });
    const info = await transport.sendMail({
      from: 'alice@acme.com',
      to: 'bob@example.com',
      cc: 'carol@example.com',
      bcc: 'dave@example.com',
      subject: 'hello',
      text: 'plain body',
      inReplyTo: '<orig-123@local>',
    });
    // smtp-server prefixes the code itself — a doubled "250 250" is a malformed reply.
    expect(info.response).toBe('250 2.0.0 Accepted for delivery');
    expect(capture.submissions).toHaveLength(1);
    const sub = capture.submissions[0]!;
    expect(sub.authenticatedUser).toBe('alice@acme.com');
    expect(sub.to).toEqual(['bob@example.com']);
    expect(sub.cc).toEqual(['carol@example.com']);
    expect(sub.bcc).toEqual(['dave@example.com']); // envelope-only recipient
    expect(sub.subject).toBe('hello');
    expect(sub.text).toContain('plain body');
    expect(sub.inReplyTo).toBe('orig-123@local');
  });

  it('accepts a Cc-only submission (empty To)', async () => {
    const { capture, port } = await start();
    await client(port, { user: 'alice@acme.com', pass: 'pw' }).sendMail({
      from: 'alice@acme.com',
      cc: 'carol@example.com',
      subject: 'cc only',
      text: 'x',
    });
    const sub = capture.submissions[0]!;
    expect(sub.to).toEqual([]);
    expect(sub.cc).toEqual(['carol@example.com']);
  });

  it('carries attachments through base64-intact', async () => {
    const { capture, port } = await start();
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252]);
    await client(port, { user: 'alice@acme.com', pass: 'pw' }).sendMail({
      from: 'alice@acme.com',
      to: 'bob@example.com',
      subject: 'file',
      text: 'see attached',
      attachments: [
        { filename: 'data.bin', content: bytes, contentType: 'application/octet-stream' },
      ],
    });
    const sub = capture.submissions[0]!;
    expect(sub.attachments).toHaveLength(1);
    expect(sub.attachments[0]!.filename).toBe('data.bin');
    expect(Buffer.from(sub.attachments[0]!.contentBase64, 'base64').equals(bytes)).toBe(true);
  });

  it('refuses AUTH with a wrong password', async () => {
    const { capture, port } = await start();
    await expect(
      client(port, { user: 'alice@acme.com', pass: 'nope' }).sendMail({
        from: 'alice@acme.com',
        to: 'bob@example.com',
        subject: 'x',
        text: 'x',
      }),
    ).rejects.toMatchObject({ responseCode: 535 });
    expect(capture.submissions).toHaveLength(0);
  });

  it('refuses unauthenticated submission outright', async () => {
    const { capture, port } = await start();
    await expect(
      client(port).sendMail({
        from: 'alice@acme.com',
        to: 'bob@example.com',
        subject: 'x',
        text: 'x',
      }),
    ).rejects.toThrow();
    expect(capture.submissions).toHaveLength(0);
  });

  it('rejects a From that is not domain-aligned with the authenticated user', async () => {
    const { capture, port } = await start();
    await expect(
      client(port, { user: 'alice@acme.com', pass: 'pw' }).sendMail({
        from: 'ceo@bank.com',
        to: 'bob@example.com',
        subject: 'spoof',
        text: 'x',
      }),
    ).rejects.toMatchObject({ responseCode: 550 });
    expect(capture.submissions).toHaveLength(0);
  });

  it('rejects over-cap recipients at RCPT time', async () => {
    const { port } = await start({ cap: 1 });
    const result = await client(port, { user: 'alice@acme.com', pass: 'pw' }).sendMail({
      from: 'alice@acme.com',
      to: 'bob@example.com, carol@example.com',
      subject: 'crowd',
      text: 'x',
    });
    expect(result.rejected).toHaveLength(1);
  });

  it('rejects an oversized message with a permanent error', async () => {
    const { capture, port } = await start({ maxBytes: 512 });
    await expect(
      client(port, { user: 'alice@acme.com', pass: 'pw' }).sendMail({
        from: 'alice@acme.com',
        to: 'bob@example.com',
        subject: 'big',
        text: 'y'.repeat(4096),
      }),
    ).rejects.toMatchObject({ responseCode: 552 });
    expect(capture.submissions).toHaveLength(0);
  });

  it('maps SubmissionRejectedError to 550 and unknown failures to 451', async () => {
    const { capture, port } = await start();
    const transport = client(port, { user: 'alice@acme.com', pass: 'pw' });
    capture.failWith = new SubmissionRejectedError('mailbox refused it');
    await expect(
      transport.sendMail({ from: 'alice@acme.com', to: 'b@x.com', subject: 's', text: 't' }),
    ).rejects.toMatchObject({ responseCode: 550 });
    capture.failWith = new Error('webmail is down');
    await expect(
      transport.sendMail({ from: 'alice@acme.com', to: 'b@x.com', subject: 's', text: 't' }),
    ).rejects.toMatchObject({ responseCode: 451 });
  });
});
