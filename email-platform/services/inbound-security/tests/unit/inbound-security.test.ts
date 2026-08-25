import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import {
  createInboundSecurity,
  runPipeline,
  DEFAULT_PIPELINE_CONFIG,
  type InboundMessage,
  type AuthResults,
} from '../../src/index';

const goodAuth: AuthResults = { spf: 'pass', dkim: 'pass', dmarc: 'pass', arc: 'pass' };

function msg(overrides: Partial<InboundMessage> = {}): InboundMessage {
  return {
    id: overrides.id ?? 'm1',
    from: overrides.from ?? 'sender@partner.com',
    to: overrides.to ?? ['me@acme.com'],
    subject: overrides.subject ?? 'Hello',
    body: overrides.body ?? 'A normal message',
    auth: overrides.auth ?? goodAuth,
    attachments: overrides.attachments ?? [],
  };
}

describe('inbound-security / dynamic reviewer roster', () => {
  const badAuth: AuthResults = { spf: 'pass', dkim: 'pass', dmarc: 'fail', arc: 'none' };

  it('consults rosterProvider (when supplied) instead of the static roster', async () => {
    const { service } = createInboundSecurity({
      clock: new FakeClock(),
      roster: { reviewers: [] }, // static roster empty — provider must win
      rosterProvider: async () => ({ reviewers: ['admin@corp.example'] }),
    });
    const r = await service.process(msg({ id: 'q1', auth: badAuth }));
    expect(r.disposition).toBe('quarantine');
    const released = await service.releaseQuarantine(r.quarantineId!, 'admin@corp.example', 'ok');
    expect(released.state).toBe('released');
  });

  it('still denies reviewers the provider does not list', async () => {
    const { service } = createInboundSecurity({
      clock: new FakeClock(),
      rosterProvider: async () => ({ reviewers: ['admin@corp.example'] }),
    });
    const r = await service.process(msg({ id: 'q2', auth: badAuth }));
    await expect(service.denyQuarantine(r.quarantineId!, 'intruder@corp.example')).rejects.toThrow(
      /not a named quarantine reviewer/,
    );
  });
});

describe('inbound-security / pipeline (SYS-INB-001/002/003)', () => {
  it('delivers clean authenticated mail', () => {
    const r = runPipeline(msg(), DEFAULT_PIPELINE_CONFIG);
    expect(r.disposition).toBe('deliver');
  });

  it('quarantines on DMARC failure', () => {
    const r = runPipeline(msg({ auth: { ...goodAuth, dmarc: 'fail' } }), DEFAULT_PIPELINE_CONFIG);
    expect(r.disposition).toBe('quarantine');
  });

  it('marks spammy content as spam', () => {
    const r = runPipeline(
      msg({ subject: 'WIRE TRANSFER', body: 'send bitcoin to the prince, act now' }),
      DEFAULT_PIPELINE_CONFIG,
    );
    expect(r.disposition).toBe('spam');
    expect(r.spamScore).toBeGreaterThanOrEqual(5);
  });

  it('rejects known malware and quarantines dangerous extensions', () => {
    const cfg = { ...DEFAULT_PIPELINE_CONFIG, maliciousHashes: ['deadbeef'] };
    expect(
      runPipeline(
        msg({ attachments: [{ filename: 'invoice.pdf', sha256: 'deadbeef', sizeBytes: 10 }] }),
        cfg,
      ).disposition,
    ).toBe('reject');
    expect(
      runPipeline(
        msg({ attachments: [{ filename: 'setup.exe', sha256: 'abc', sizeBytes: 10 }] }),
        cfg,
      ).disposition,
    ).toBe('quarantine');
  });
});

describe('inbound-security / quarantine workflow (SYS-INB-004)', () => {
  it('quarantines and only named reviewers can release', async () => {
    const clock = new FakeClock(new Date('2026-01-01T00:00:00Z'));
    const { service } = createInboundSecurity({
      clock,
      roster: { reviewers: ['secops@acme.com'] },
    });

    const res = await service.process(msg({ id: 'bad', auth: { ...goodAuth, dmarc: 'fail' } }));
    expect(res.disposition).toBe('quarantine');
    const qid = res.quarantineId!;

    await expect(service.releaseQuarantine(qid, 'random@acme.com')).rejects.toThrow();

    const released = await service.releaseQuarantine(qid, 'secops@acme.com', 'false positive');
    expect(released.state).toBe('released');
    expect(released.reviewedBy).toBe('secops@acme.com');
  });
});

describe('inbound-security / logging + journaling (SYS-INB-005/006)', () => {
  it('logs every disposition searchably and journals retained inbound', async () => {
    const { service, journal } = createInboundSecurity({ retainInbound: true });
    await service.process(msg({ id: 'm-find', subject: 'Quarterly report' }));
    await service.process(msg({ id: 'm-spam', subject: 'WIRE TRANSFER bitcoin prince act now' }));

    const all = await service.searchDispositions({});
    expect(all).toHaveLength(2);
    const found = await service.searchDispositions({ text: 'quarterly' });
    expect(found).toHaveLength(1);
    const spam = await service.searchDispositions({ disposition: 'spam' });
    expect(spam).toHaveLength(1);

    expect(journal.journaled).toHaveLength(2);
  });
});

describe('inbound-security / investigation access (SYS-INB-009)', () => {
  it('requires a justification and records the access', async () => {
    const { service, audit } = createInboundSecurity();
    await expect(service.viewForInvestigation('analyst', 'm1', '   ')).rejects.toThrow();
    await service.viewForInvestigation('analyst', 'm1', 'phishing triage TICKET-42');
    expect(audit.accesses).toHaveLength(1);
    expect(audit.accesses[0]?.justification).toContain('TICKET-42');
  });
});

describe('DMARC failure honours the sender domain’s published policy', () => {
  const base = {
    id: 'm1',
    from: 'someone@partner.com',
    to: ['dev@acme.com'],
    subject: 'hello',
    body: 'hi',
    attachments: [],
    headers: {},
  };

  it('p=none is delivered with a banner, not quarantined', () => {
    // gmail.com publishes p=none. Quarantining its mail overrode the owner's explicit
    // "monitoring only" and withheld every legitimate message.
    const result = runPipeline(
      {
        ...base,
        auth: {
          spf: 'none',
          dkim: 'fail',
          dmarc: 'fail',
          arc: 'none',
          dmarcDisposition: 'deliver',
        },
      },
      DEFAULT_PIPELINE_CONFIG,
    );
    expect(result.disposition).toBe('banner');
  });

  it('p=quarantine is quarantined', () => {
    const result = runPipeline(
      {
        ...base,
        auth: {
          spf: 'fail',
          dkim: 'fail',
          dmarc: 'fail',
          arc: 'none',
          dmarcDisposition: 'quarantine',
        },
      },
      DEFAULT_PIPELINE_CONFIG,
    );
    expect(result.disposition).toBe('quarantine');
  });

  it('p=reject is withheld as quarantine, so it stays recoverable rather than vanishing', () => {
    const result = runPipeline(
      {
        ...base,
        auth: { spf: 'fail', dkim: 'fail', dmarc: 'fail', arc: 'none', dmarcDisposition: 'reject' },
      },
      DEFAULT_PIPELINE_CONFIG,
    );
    expect(result.disposition).toBe('quarantine');
  });

  it('an unknown policy stays conservative and quarantines', () => {
    const result = runPipeline(
      { ...base, auth: { spf: 'fail', dkim: 'fail', dmarc: 'fail', arc: 'none' } },
      DEFAULT_PIPELINE_CONFIG,
    );
    expect(result.disposition).toBe('quarantine');
  });
});

describe('DMARC misalignment allowlist', () => {
  const esri = {
    id: 'm1',
    from: 'GISTraining@esri.com',
    to: ['syamraju@oxiumev.com'],
    subject: 'Do You Want to Be a Catalyst for Transformation?',
    body: 'training',
    attachments: [],
    headers: {},
  };
  const cfg = { ...DEFAULT_PIPELINE_CONFIG, dmarcAllowlist: ['esri.com'] };

  it('delivers an allowlisted sender that is merely MISALIGNED, with a banner', () => {
    // Esri sends via Marketo: SPF passes for the relay, but it is not aligned with esri.com, whose
    // own policy is p=reject — so every message it sends fails DMARC.
    const r = runPipeline(
      {
        ...esri,
        auth: { spf: 'pass', dkim: 'none', dmarc: 'fail', arc: 'none', dmarcDisposition: 'reject' },
      },
      cfg,
    );
    expect(r.disposition).toBe('banner');
  });

  it('does NOT let the allowlist become a spoofing hole', () => {
    // Same From domain, but nothing authenticated it — this is what a forger sends. The allowlist
    // must grant such a message exactly nothing.
    const r = runPipeline(
      {
        ...esri,
        from: 'GISTraining@esri.com',
        auth: { spf: 'fail', dkim: 'fail', dmarc: 'fail', arc: 'none', dmarcDisposition: 'reject' },
      },
      cfg,
    );
    expect(r.disposition).toBe('quarantine');
  });

  it('does not leak the allowance to a lookalike domain', () => {
    const r = runPipeline(
      {
        ...esri,
        from: 'GISTraining@esri.com.attacker.test',
        auth: { spf: 'pass', dkim: 'none', dmarc: 'fail', arc: 'none', dmarcDisposition: 'reject' },
      },
      cfg,
    );
    expect(r.disposition).toBe('quarantine');
  });

  it('still quarantines an unlisted sender that passed SPF but is misaligned', () => {
    const r = runPipeline(
      {
        ...esri,
        from: 'someone@notlisted.test',
        auth: { spf: 'pass', dkim: 'none', dmarc: 'fail', arc: 'none', dmarcDisposition: 'reject' },
      },
      cfg,
    );
    expect(r.disposition).toBe('quarantine');
  });
});
