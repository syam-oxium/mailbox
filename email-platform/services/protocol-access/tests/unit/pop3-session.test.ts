import { describe, expect, it } from 'vitest';
import { Pop3Session } from '../../src/application/pop3';
import {
  InMemoryAuthenticator,
  InMemoryMaildropLocks,
  InMemoryMailStore,
} from '../../src/adapters/outbound/in-memory';

const MSG_A = 'Subject: a\r\n\r\nhi';
const MSG_B = 'Subject: b\r\n\r\nhello there';
const MSG_DOTS = 'Subject: dots\r\n\r\n.hidden\r\nplain\r\n..double';

function fixture() {
  const store = new InMemoryMailStore().seed('alice@acme.com', [
    { id: 'msg-a', raw: MSG_A },
    { id: 'msg-b', raw: MSG_B },
    { id: 'msg-dots', raw: MSG_DOTS },
  ]);
  const auth = new InMemoryAuthenticator().add('alice@acme.com', 'pw', 'alice@acme.com');
  const locks = new InMemoryMaildropLocks();
  const session = new Pop3Session({ store, auth, locks });
  return { store, auth, locks, session };
}

async function login(session: Pop3Session): Promise<void> {
  await session.command('USER alice@acme.com');
  const res = await session.command('PASS pw');
  expect(res).toContain('+OK');
}

describe('Pop3Session (SYS-PROTO-002, RFC 1939)', () => {
  it('authenticates USER/PASS and reports the maildrop size', async () => {
    const { session } = fixture();
    expect(session.greeting()).toContain('+OK');
    expect(await session.command('USER alice@acme.com')).toBe('+OK send PASS');
    expect(await session.command('PASS pw')).toBe('+OK maildrop has 3 messages');
  });

  it('rejects PASS before USER and clears the user on failure', async () => {
    const { session } = fixture();
    expect(await session.command('PASS pw')).toContain('-ERR');
    await session.command('USER alice@acme.com');
    expect(await session.command('PASS wrong')).toContain('[AUTH]');
    // After a failed PASS the client must start over with USER (RFC 1939 §7).
    expect(await session.command('PASS pw')).toContain('send USER first');
  });

  it('preserves whitespace in the PASS argument (RFC 1939: the rest of the line IS the password)', async () => {
    const store = new InMemoryMailStore().seed('bob@acme.com', [{ id: 'msg-x', raw: MSG_A }]);
    const auth = new InMemoryAuthenticator().add(
      'bob@acme.com',
      'pw with  spaces ',
      'bob@acme.com',
    );
    const session = new Pop3Session({ store, auth });
    await session.command('USER bob@acme.com');
    // Double space and trailing space must reach the authenticator verbatim.
    expect(await session.command('PASS pw with  spaces ')).toBe('+OK maildrop has 1 messages');
  });

  it('answers CAPA in both phases with TOP/UIDL/PIPELINING', async () => {
    const { session } = fixture();
    const before = await session.command('CAPA');
    expect(before).toContain('UIDL');
    expect(before).toContain('TOP');
    expect(before).toContain('PIPELINING');
    await login(session);
    expect(await session.command('CAPA')).toContain('UIDL');
  });

  it('STAT/LIST/UIDL report the maildrop, including single-message forms', async () => {
    const { session } = fixture();
    await login(session);
    const total = Buffer.byteLength(MSG_A) + Buffer.byteLength(MSG_B) + Buffer.byteLength(MSG_DOTS);
    expect(await session.command('STAT')).toBe(`+OK 3 ${total}`);
    expect(await session.command(`LIST 2`)).toBe(`+OK 2 ${Buffer.byteLength(MSG_B)}`);
    const list = await session.command('LIST');
    expect(list).toContain(`1 ${Buffer.byteLength(MSG_A)}`);
    expect(list.endsWith('.')).toBe(true);
    const uidl = await session.command('UIDL');
    expect(uidl).toContain('1 msg-a');
    expect(uidl).toContain('3 msg-dots');
    expect(await session.command('UIDL 2')).toBe('+OK 2 msg-b');
  });

  it('keeps message numbers STABLE after DELE (no renumbering)', async () => {
    const { session } = fixture();
    await login(session);
    expect(await session.command('DELE 1')).toContain('+OK');
    // Message 2 keeps its number; message 1 becomes unavailable.
    expect(await session.command('LIST 2')).toBe(`+OK 2 ${Buffer.byteLength(MSG_B)}`);
    expect(await session.command('RETR 1')).toBe('-ERR message deleted');
    expect(await session.command('DELE 1')).toBe('-ERR message deleted');
    const stat = await session.command('STAT');
    expect(stat).toBe(`+OK 2 ${Buffer.byteLength(MSG_B) + Buffer.byteLength(MSG_DOTS)}`);
    const list = await session.command('LIST');
    expect(list).not.toContain(`1 ${Buffer.byteLength(MSG_A)}`);
    expect(list).toContain(`2 ${Buffer.byteLength(MSG_B)}`);
  });

  it('RSET restores every deletion mark', async () => {
    const { session } = fixture();
    await login(session);
    await session.command('DELE 1');
    await session.command('DELE 2');
    expect(await session.command('RSET')).toBe('+OK');
    expect(await session.command('STAT')).toContain('+OK 3');
    expect(await session.command('RETR 1')).toContain('hi');
  });

  it('RETR returns the message byte-stuffed', async () => {
    const { session } = fixture();
    await login(session);
    const res = await session.command('RETR 3');
    expect(res).toContain('..hidden'); // '.hidden' stuffed
    expect(res).toContain('...double'); // '..double' stuffed
    expect(res).toContain('plain');
    expect(res.endsWith('\r\n.')).toBe(true);
  });

  it('TOP returns headers plus the first N body lines', async () => {
    const { session } = fixture();
    await login(session);
    const zero = await session.command('TOP 3 0');
    expect(zero).toContain('Subject: dots');
    expect(zero).not.toContain('hidden');
    const one = await session.command('TOP 3 1');
    expect(one).toContain('..hidden');
    expect(one).not.toContain('plain');
    expect(await session.command('TOP 3 x')).toContain('-ERR');
  });

  it('QUIT flushes deletion marks durably (UPDATE phase)', async () => {
    const { store, session } = fixture();
    await login(session);
    await session.command('DELE 1');
    const bye = await session.command('QUIT');
    expect(bye).toContain('1 messages deleted');
    expect(session.isClosed()).toBe(true);
    expect((await store.list('alice@acme.com')).map((m) => m.id)).toEqual(['msg-b', 'msg-dots']);
  });

  it('QUIT with no marks deletes nothing', async () => {
    const { store, session } = fixture();
    await login(session);
    expect(await session.command('QUIT')).toBe('+OK bye');
    expect(await store.list('alice@acme.com')).toHaveLength(3);
  });

  it('a second concurrent session cannot lock the same maildrop', async () => {
    const { store, auth, locks, session } = fixture();
    await login(session);
    const second = new Pop3Session({ store, auth, locks });
    await second.command('USER alice@acme.com');
    expect(await second.command('PASS pw')).toContain('[IN-USE]');
    // The first session releasing frees the maildrop for the next login.
    session.release();
    const third = new Pop3Session({ store, auth, locks });
    await third.command('USER alice@acme.com');
    expect(await third.command('PASS pw')).toContain('+OK');
  });

  it('rejects transaction commands before login and everything after QUIT', async () => {
    const { session } = fixture();
    expect(await session.command('STAT')).toContain('-ERR');
    await session.command('QUIT');
    expect(await session.command('STAT')).toBe('-ERR session closed');
    expect(await session.command('CAPA')).toBe('-ERR session closed');
  });

  it('answers NOOP and rejects bad message numbers', async () => {
    const { session } = fixture();
    await login(session);
    expect(await session.command('NOOP')).toBe('+OK');
    expect(await session.command('RETR 0')).toContain('-ERR');
    expect(await session.command('RETR 99')).toBe('-ERR no such message');
    expect(await session.command('RETR abc')).toContain('-ERR');
  });
});
