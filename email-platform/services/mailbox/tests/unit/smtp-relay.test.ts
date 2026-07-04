import { describe, it, expect } from 'vitest';
import {
  SmtpRelayOutbound,
  createOutbound,
  readSmtpConfig,
  readDkimConfig,
  CapturingOutbound,
  type MailTransport,
} from '../../src/index';

function fakeTransport() {
  const sent: Array<Parameters<MailTransport['sendMail']>[0]> = [];
  const transport: MailTransport = {
    async sendMail(message) {
      sent.push(message);
      return { messageId: `msg-${sent.length}` };
    },
  };
  return { transport, sent };
}

const keyFor = (d: string) => ({ domainName: d, keySelector: 'grovia', privateKey: `KEY-${d}` });

describe('SmtpRelayOutbound (SYS-MBX-002 real outbound transport)', () => {
  it('transmits a plain-text envelope to the relay', async () => {
    const { transport, sent } = fakeTransport();
    const relay = new SmtpRelayOutbound(transport);
    await relay.send({
      from: 'me@acme.com',
      to: ['a@x.com', 'b@y.com'],
      subject: 'Hi',
      body: 'hello there',
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      from: 'me@acme.com',
      to: 'a@x.com, b@y.com',
      subject: 'Hi',
      text: 'hello there',
    });
    expect(sent[0]?.html).toBeUndefined();
  });

  it('sets a visible Cc header and a private (envelope-only) Bcc, keeping both out of To', async () => {
    const { transport, sent } = fakeTransport();
    const relay = new SmtpRelayOutbound(transport);
    await relay.send({
      from: 'me@acme.com',
      to: ['a@x.com'],
      cc: ['c1@x.com', 'c2@x.com'],
      bcc: ['secret@x.com'],
      subject: 'Hi',
      body: 'hello',
    });
    expect(sent[0]?.to).toBe('a@x.com'); // Cc/Bcc are NOT merged into To
    expect(sent[0]?.cc).toBe('c1@x.com, c2@x.com'); // visible Cc header
    expect(sent[0]?.bcc).toBe('secret@x.com'); // nodemailer delivers Bcc via envelope, not a header
  });

  it('omits cc/bcc fields entirely when there are none', async () => {
    const { transport, sent } = fakeTransport();
    const relay = new SmtpRelayOutbound(transport);
    await relay.send({ from: 'me@acme.com', to: ['a@x.com'], subject: 'Hi', body: 'hello' });
    expect(sent[0]?.cc).toBeUndefined();
    expect(sent[0]?.bcc).toBeUndefined();
  });

  it('sends HTML bodies with a stripped text alternative', async () => {
    const { transport, sent } = fakeTransport();
    const relay = new SmtpRelayOutbound(transport);
    await relay.send({
      from: 'me@acme.com',
      to: ['a@x.com'],
      subject: 'Rich',
      body: '<p>Hello <strong>world</strong></p>',
    });
    expect(sent[0]?.html).toBe('<p>Hello <strong>world</strong></p>');
    expect(sent[0]?.text).toBe('Hello world');
  });
});

describe('readSmtpConfig / createOutbound (env-gated composition)', () => {
  it('returns null + falls back to CapturingOutbound when unconfigured', () => {
    expect(readSmtpConfig({})).toBeNull();
    expect(createOutbound({})).toBeInstanceOf(CapturingOutbound);
  });

  it('accepts a loopback relay with NO auth (only SMTP_HOST set)', () => {
    expect(readSmtpConfig({ SMTP_HOST: '127.0.0.1' })).toEqual({
      host: '127.0.0.1',
      port: 587,
      secure: false,
      user: '',
      pass: '',
    });
    // must build a REAL relay, not silently capture in memory
    expect(createOutbound({ SMTP_HOST: '127.0.0.1' })).toBeInstanceOf(SmtpRelayOutbound);
  });

  it('parses a full relay config, defaulting port 587 / STARTTLS', () => {
    const cfg = readSmtpConfig({ SMTP_HOST: 'smtp.example.com', SMTP_USER: 'u', SMTP_PASS: 'p' });
    expect(cfg).toEqual({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      user: 'u',
      pass: 'p',
    });
  });

  it('treats port 465 as implicit TLS', () => {
    const cfg = readSmtpConfig({
      SMTP_HOST: 'smtp.example.com',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
      SMTP_PORT: '465',
    });
    expect(cfg?.secure).toBe(true);
  });

  it('rejects an invalid port', () => {
    expect(() =>
      readSmtpConfig({ SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_PORT: 'nope' }),
    ).toThrow(/Invalid SMTP_PORT/);
  });
});

describe('readDkimConfig (outbound signing)', () => {
  it('returns null when unconfigured', () => {
    expect(readDkimConfig({})).toBeNull();
    expect(readDkimConfig({ DKIM_DOMAIN: 'acme.com' })).toBeNull();
  });

  it('accepts an inline PEM private key', () => {
    const pem = '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----';
    expect(
      readDkimConfig({ DKIM_DOMAIN: 'acme.com', DKIM_SELECTOR: 'grovia', DKIM_PRIVATE_KEY: pem }),
    ).toEqual({ domainName: 'acme.com', keySelector: 'grovia', privateKey: pem });
  });

  it('base64-decodes a private key that is not already PEM', () => {
    const pem = '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----';
    const b64 = Buffer.from(pem, 'utf8').toString('base64');
    expect(
      readDkimConfig({ DKIM_DOMAIN: 'acme.com', DKIM_SELECTOR: 'grovia', DKIM_PRIVATE_KEY: b64 })
        ?.privateKey,
    ).toBe(pem);
  });
});

describe('SmtpRelayOutbound — per-domain DKIM signing (DMARC alignment for every hosted domain)', () => {
  it('signs each message with ITS From-domain key via the resolver', async () => {
    const { transport, sent } = fakeTransport();
    const relay = new SmtpRelayOutbound(transport, { resolver: async (fd) => keyFor(fd) });
    await relay.send({ from: 'a@oxium.org', to: ['x@z.com'], subject: 's', body: 'b' });
    await relay.send({ from: 'b@threadmail.space', to: ['x@z.com'], subject: 's', body: 'b' });
    expect(sent[0]?.dkim).toEqual(keyFor('oxium.org'));
    expect(sent[1]?.dkim).toEqual(keyFor('threadmail.space'));
  });

  it('uses the env fallback ONLY when its domain matches the From-domain', async () => {
    const { transport, sent } = fakeTransport();
    const relay = new SmtpRelayOutbound(transport, { fallback: keyFor('threadmail.space') });
    await relay.send({ from: 'u@threadmail.space', to: ['x@z.com'], subject: 's', body: 'b' });
    await relay.send({ from: 'u@oxium.org', to: ['x@z.com'], subject: 's', body: 'b' });
    expect(sent[0]?.dkim).toEqual(keyFor('threadmail.space')); // matches → signed
    expect(sent[1]?.dkim).toBeUndefined(); // mismatch → never sign with the wrong domain's key
  });

  it('prefers the resolver over the env fallback', async () => {
    const { transport, sent } = fakeTransport();
    const relay = new SmtpRelayOutbound(transport, {
      resolver: async (fd) => keyFor(fd),
      fallback: keyFor('threadmail.space'),
    });
    await relay.send({ from: 'a@oxium.org', to: ['x@z.com'], subject: 's', body: 'b' });
    expect(sent[0]?.dkim).toEqual(keyFor('oxium.org'));
  });

  it('does not sign when neither resolver nor a matching fallback provides a key', async () => {
    const { transport, sent } = fakeTransport();
    const relay = new SmtpRelayOutbound(transport, { resolver: async () => null });
    await relay.send({ from: 'a@oxium.org', to: ['x@z.com'], subject: 's', body: 'b' });
    expect(sent[0]?.dkim).toBeUndefined();
  });
});
