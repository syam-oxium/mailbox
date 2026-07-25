import { describe, it, expect } from 'vitest';
import { simpleParser } from 'mailparser';
import {
  ingestRaw,
  toInboundMessage,
  toDeliverableAttachments,
  type Deliver,
  type DeliverableMessage,
  type IngestDeps,
} from '../../src/index';
import type { AuthResults } from '../../src/domain/pipeline';
import type { Disposition } from '../../src/domain/disposition';

const PASS: AuthResults = { spf: 'pass', dkim: 'pass', dmarc: 'pass', arc: 'pass' };

const RAW = [
  'From: Ada <ada@partner.com>',
  'To: me@acme.com, ops@acme.com',
  'Subject: Report',
  'Message-ID: <m1@partner.com>',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="B"',
  '',
  '--B',
  'Content-Type: text/plain',
  '',
  'Body text',
  '--B',
  'Content-Type: application/octet-stream',
  'Content-Disposition: attachment; filename="a.txt"',
  'Content-Transfer-Encoding: base64',
  '',
  'aGVsbG8=', // "hello"
  '--B--',
  '',
].join('\r\n');

function fakeDeps(disposition: Disposition, quarantineId?: string) {
  const delivered: DeliverableMessage[] = [];
  const deliver: Deliver = async (m) => {
    delivered.push(m);
  };
  const deps: IngestDeps = {
    inbound: {
      async process() {
        return {
          disposition,
          pipeline: { disposition, spamScore: 0, stages: [] },
          ...(quarantineId ? { quarantineId } : {}),
        };
      },
    },
    deliver,
    ids: { next: () => 'inb-1' },
    authenticate: async () => PASS,
  };
  return { deps, delivered };
}

describe('toInboundMessage (MIME → pipeline message)', () => {
  it('maps from/to/subject/body and hashes attachments with sha256', async () => {
    const parsed = await simpleParser(Buffer.from(RAW));
    const msg = toInboundMessage('inb-1', parsed, PASS);
    expect(msg.from).toBe('ada@partner.com');
    expect(msg.to).toEqual(['me@acme.com', 'ops@acme.com']);
    expect(msg.subject).toBe('Report');
    expect(msg.body).toContain('Body text');
    expect(msg.attachments).toHaveLength(1);
    expect(msg.attachments[0]).toMatchObject({ filename: 'a.txt', sizeBytes: 5 });
    // sha256("hello")
    expect(msg.attachments[0]?.sha256).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    );
  });
});

describe('toDeliverableAttachments (MIME → deliverable bytes)', () => {
  it('carries raw bytes (base64), contentType, size and sha256', async () => {
    const parsed = await simpleParser(Buffer.from(RAW));
    const atts = toDeliverableAttachments(parsed);
    expect(atts).toHaveLength(1);
    expect(atts[0]).toMatchObject({
      filename: 'a.txt',
      contentType: 'text/plain',
      sizeBytes: 5,
      inline: false,
    });
    // "hello" round-trips through base64…
    expect(Buffer.from(atts[0]!.contentBase64, 'base64').toString()).toBe('hello');
    // …and keeps the same sha256 the scanner sees.
    expect(atts[0]?.sha256).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    );
  });
});

describe('ingestRaw (parse → pipeline → conditional delivery)', () => {
  it('delivers a message the pipeline accepts', async () => {
    const { deps, delivered } = fakeDeps('deliver');
    const result = await ingestRaw(deps, Buffer.from(RAW), {});
    expect(result).toMatchObject({
      disposition: 'deliver',
      delivered: true,
      from: 'ada@partner.com',
      recipients: ['me@acme.com', 'ops@acme.com'],
    });
    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toMatchObject({ from: 'ada@partner.com', subject: 'Report' });
    // Message-IDs are canonicalized bracket-free so they match our stored/threaded ids.
    expect(delivered[0]?.messageIdHeader).toBe('m1@partner.com');
  });

  it('delivers to the SMTP envelope recipients when provided — not the To header', async () => {
    // Bcc-style delivery: the envelope names a recipient that appears nowhere in the headers.
    // RFC 5321 makes the envelope authoritative; keying delivery off the To header silently
    // loses Bcc'd and Cc'd mail.
    const { deps, delivered } = fakeDeps('deliver');
    const result = await ingestRaw(deps, Buffer.from(RAW), {
      rcptTo: ['bcc-target@acme.com'],
    });
    expect(result.recipients).toEqual(['bcc-target@acme.com']);
    expect(delivered[0]?.to).toEqual(['bcc-target@acme.com']);
  });

  it('falls back to the To header when no envelope recipients are provided', async () => {
    const { deps, delivered } = fakeDeps('deliver');
    await ingestRaw(deps, Buffer.from(RAW), { rcptTo: [] });
    expect(delivered[0]?.to).toEqual(['me@acme.com', 'ops@acme.com']);
  });

  it('propagates References + In-Reply-To (bracket-free) so replies thread', async () => {
    const REPLY = [
      'From: Ada <ada@partner.com>',
      'To: me@acme.com',
      'Subject: Re: Report',
      'Message-ID: <m2@partner.com>',
      'In-Reply-To: <m1@partner.com>',
      'References: <m0@partner.com> <m1@partner.com>',
      '',
      'reply body',
      '',
    ].join('\r\n');
    const { deps, delivered } = fakeDeps('deliver');
    await ingestRaw(deps, Buffer.from(REPLY), {});
    expect(delivered[0]?.references).toEqual(['m0@partner.com', 'm1@partner.com']);
  });

  it('threads attachment bytes + contentType through to the delivered envelope', async () => {
    const { deps, delivered } = fakeDeps('deliver');
    await ingestRaw(deps, Buffer.from(RAW), {});
    const atts = delivered[0]?.attachments ?? [];
    expect(atts).toHaveLength(1);
    expect(atts[0]?.contentType).toBe('text/plain');
    expect(Buffer.from(atts[0]!.contentBase64, 'base64').toString()).toBe('hello');
  });

  it('withholds a quarantined message from the inbox', async () => {
    const { deps, delivered } = fakeDeps('quarantine', 'q-9');
    const result = await ingestRaw(deps, Buffer.from(RAW), {});
    expect(result).toMatchObject({
      disposition: 'quarantine',
      delivered: false,
      quarantineId: 'q-9',
    });
    expect(delivered).toHaveLength(0);
  });
});
