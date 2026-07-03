import { describe, it, expect } from 'vitest';
import { validateSubmission, type SubmissionPolicy } from '../../src/domain/submission';
import { Pop3Session } from '../../src/application/pop3';
import { InMemoryMailStore, InMemoryAuthenticator } from '../../src/adapters/outbound/in-memory';

const policy: SubmissionPolicy = {
  recipientsPerMessageCap: 3,
  maxMessageBytes: 1000,
  enforceFromAlignment: true,
};

describe('protocol-access / SMTP submission (SYS-PROTO-001)', () => {
  it('accepts an aligned submission within caps', () => {
    const r = validateSubmission(
      {
        authenticatedUser: 'alice@acme.com',
        from: 'alice@acme.com',
        to: ['bob@beta.com'],
        sizeBytes: 200,
      },
      policy,
    );
    expect(r.ok).toBe(true);
  });

  it('rejects spoofed From (alignment) and over-cap recipients', () => {
    const spoof = validateSubmission(
      {
        authenticatedUser: 'alice@acme.com',
        from: 'ceo@bank.com',
        to: ['bob@beta.com'],
        sizeBytes: 10,
      },
      policy,
    );
    expect(spoof.ok).toBe(false);

    const tooMany = validateSubmission(
      {
        authenticatedUser: 'alice@acme.com',
        from: 'alice@acme.com',
        to: ['a@x.com', 'b@x.com', 'c@x.com', 'd@x.com'],
        sizeBytes: 10,
      },
      policy,
    );
    expect(tooMany.ok).toBe(false);
  });
});

describe('protocol-access / POP3 session (SYS-PROTO-002)', () => {
  it('authenticates and retrieves messages', async () => {
    const store = new InMemoryMailStore().seed('mbx1', [
      { uid: 1, sizeBytes: 12, raw: 'Subject: a\r\n\r\nhi' },
      { uid: 2, sizeBytes: 20, raw: 'Subject: b\r\n\r\nhello there' },
    ]);
    const auth = new InMemoryAuthenticator().add('alice@acme.com', 'pw', 'mbx1');
    const s = new Pop3Session(store, auth);

    expect(s.greeting()).toContain('+OK');
    expect(await s.command('USER alice@acme.com')).toBe('+OK');
    expect(await s.command('PASS pw')).toContain('2 messages');
    expect(await s.command('STAT')).toBe('+OK 2 32');
    expect(await s.command('RETR 1')).toContain('hi');
    expect(await s.command('DELE 1')).toContain('+OK');
    expect(await s.command('STAT')).toBe('+OK 1 20');
    expect(await s.command('QUIT')).toContain('bye');
    expect(s.isClosed()).toBe(true);
  });

  it('rejects bad credentials', async () => {
    const s = new Pop3Session(new InMemoryMailStore(), new InMemoryAuthenticator());
    await s.command('USER nobody@acme.com');
    expect(await s.command('PASS wrong')).toContain('-ERR');
  });
});
