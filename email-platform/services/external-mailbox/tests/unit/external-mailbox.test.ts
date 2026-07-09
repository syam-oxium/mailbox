import { describe, expect, it } from 'vitest';
import { NotFoundError, PermissionDeniedError, ValidationError } from '@email-platform/domain-core';
import {
  ExternalMailboxService,
  InMemoryExternalAccountRepo,
  type AddAccountInput,
  type ExternalMailAccount,
  type ExternalMailConnector,
  type ExternalMessage,
  type ExternalMessageSummary,
  type OutgoingExternalMail,
} from '../../src/index';

class FakeConnector implements ExternalMailConnector {
  verifyCalls = 0;
  sent: { account: ExternalMailAccount; mail: OutgoingExternalMail }[] = [];
  failVerify = false;
  failList = false;
  inbox: ExternalMessageSummary[] = [];
  message: ExternalMessage | null = null;

  async verify(): Promise<void> {
    this.verifyCalls += 1;
    if (this.failVerify) throw new Error('Sign-in failed');
  }
  async listInbox(): Promise<ExternalMessageSummary[]> {
    if (this.failList) throw new Error('Could not reach imap.example.com');
    return this.inbox;
  }
  async fetchMessage(): Promise<ExternalMessage | null> {
    return this.message;
  }
  async send(account: ExternalMailAccount, mail: OutgoingExternalMail): Promise<void> {
    this.sent.push({ account, mail });
  }
}

class FixedClock {
  private t = 0;
  now(): Date {
    this.t += 1000;
    return new Date(this.t);
  }
}

class SeqIds {
  private n = 0;
  next(prefix = 'id'): string {
    this.n += 1;
    return `${prefix}-${this.n}`;
  }
}

const OWNER = 'me@acme.com';

function makeService() {
  const repo = new InMemoryExternalAccountRepo();
  const connector = new FakeConnector();
  const service = new ExternalMailboxService({
    repo,
    connector,
    ids: new SeqIds(),
    clock: new FixedClock(),
  });
  return { service, repo, connector };
}

function gmailInput(overrides: Partial<AddAccountInput> = {}): AddAccountInput {
  return {
    ownerEmail: OWNER,
    provider: 'gmail',
    accountEmail: 'personal@gmail.com',
    password: 'app-password',
    ...overrides,
  };
}

describe('ExternalMailboxService.addAccount', () => {
  it('verifies against the connector, resolves preset servers, and persists', async () => {
    const { service, repo, connector } = makeService();
    const view = await service.addAccount(gmailInput());

    expect(connector.verifyCalls).toBe(1);
    expect(view.accountEmail).toBe('personal@gmail.com');
    expect(view.providerLabel).toBe('Gmail');
    const stored = await repo.get(view.id);
    expect(stored?.imap.host).toBe('imap.gmail.com');
    expect(stored?.smtp.host).toBe('smtp.gmail.com');
    expect(stored?.credentials).toEqual({ user: 'personal@gmail.com', pass: 'app-password' });
  });

  it('never sends credentials or servers in the view', async () => {
    const { service } = makeService();
    const view = await service.addAccount(gmailInput());
    expect(view).not.toHaveProperty('credentials');
    expect(view).not.toHaveProperty('imap');
    expect(view).not.toHaveProperty('smtp');
    expect(view).not.toHaveProperty('ownerEmail');
  });

  it('stores nothing when verification fails', async () => {
    const { service, repo, connector } = makeService();
    connector.failVerify = true;
    await expect(service.addAccount(gmailInput())).rejects.toThrow('Sign-in failed');
    expect(await repo.listByOwner(OWNER)).toHaveLength(0);
  });

  it('rejects a custom provider without server settings', async () => {
    const { service } = makeService();
    await expect(
      service.addAccount(gmailInput({ provider: 'custom', accountEmail: 'me@corp.io' })),
    ).rejects.toThrow(ValidationError);
  });

  it('accepts a custom provider with explicit servers', async () => {
    const { service, repo } = makeService();
    const view = await service.addAccount(
      gmailInput({
        provider: 'custom',
        accountEmail: 'me@corp.io',
        imap: { host: 'mail.corp.io', port: 993, secure: true },
        smtp: { host: 'mail.corp.io', port: 465, secure: true },
      }),
    );
    expect((await repo.get(view.id))?.imap.host).toBe('mail.corp.io');
  });

  it('rejects an invalid address, a missing password, and a duplicate account', async () => {
    const { service } = makeService();
    await expect(service.addAccount(gmailInput({ accountEmail: 'nope' }))).rejects.toThrow(
      ValidationError,
    );
    await expect(service.addAccount(gmailInput({ password: '' }))).rejects.toThrow(
      ValidationError,
    );
    await service.addAccount(gmailInput());
    await expect(service.addAccount(gmailInput())).rejects.toThrow('already connected');
  });

  it('cycles colors across accounts', async () => {
    const { service } = makeService();
    const a = await service.addAccount(gmailInput());
    const b = await service.addAccount(gmailInput({ accountEmail: 'second@gmail.com' }));
    expect(a.color).not.toBe(b.color);
  });
});

describe('ownership', () => {
  it('scopes listAccounts to the owner and blocks cross-user access', async () => {
    const { service } = makeService();
    const mine = await service.addAccount(gmailInput());
    await service.addAccount(gmailInput({ ownerEmail: 'other@acme.com', accountEmail: 'o@gmail.com' }));

    const listed = await service.listAccounts(OWNER);
    expect(listed.map((a) => a.id)).toEqual([mine.id]);

    await expect(
      service.removeAccount({ ownerEmail: 'other@acme.com', id: mine.id }),
    ).rejects.toThrow(PermissionDeniedError);
    await expect(service.getAccount({ ownerEmail: OWNER, id: 'missing' })).rejects.toThrow(
      NotFoundError,
    );
  });

  it('removes an owned account', async () => {
    const { service, repo } = makeService();
    const view = await service.addAccount(gmailInput());
    await service.removeAccount({ ownerEmail: OWNER, id: view.id });
    expect(await repo.get(view.id)).toBeNull();
  });
});

describe('inbox + status tracking', () => {
  it('lists the inbox and clears a previous error on success', async () => {
    const { service, repo, connector } = makeService();
    const view = await service.addAccount(gmailInput());
    connector.inbox = [
      {
        uid: 7,
        subject: 'Hello',
        from: { name: 'Ada', address: 'ada@partner.com' },
        date: new Date(5000),
        seen: false,
      },
    ];
    await repo.put({ ...(await repo.get(view.id))!, status: 'error', error: 'old failure' });

    const rows = await service.listInbox({ ownerEmail: OWNER, id: view.id });
    expect(rows).toHaveLength(1);
    const after = await repo.get(view.id);
    expect(after?.status).toBe('connected');
    expect(after?.error).toBeUndefined();
  });

  it('marks the account error (persisted) when the pull fails, and rethrows', async () => {
    const { service, repo, connector } = makeService();
    const view = await service.addAccount(gmailInput());
    connector.failList = true;
    await expect(service.listInbox({ ownerEmail: OWNER, id: view.id })).rejects.toThrow(
      'Could not reach',
    );
    const after = await repo.get(view.id);
    expect(after?.status).toBe('error');
    expect(after?.error).toContain('Could not reach');
  });
});

describe('sendFromAccount', () => {
  it('validates recipients and sends through the connector', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(gmailInput());
    await service.sendFromAccount({
      ownerEmail: OWNER,
      id: view.id,
      mail: { to: [' ada@partner.com '], subject: ' Hi ', text: 'Hello there' },
    });
    expect(connector.sent).toHaveLength(1);
    expect(connector.sent[0]!.mail.to).toEqual(['ada@partner.com']);
    expect(connector.sent[0]!.mail.subject).toBe('Hi');
  });

  it('rejects empty and malformed recipients', async () => {
    const { service } = makeService();
    const view = await service.addAccount(gmailInput());
    await expect(
      service.sendFromAccount({
        ownerEmail: OWNER,
        id: view.id,
        mail: { to: [], subject: 'x', text: 'y' },
      }),
    ).rejects.toThrow(ValidationError);
    await expect(
      service.sendFromAccount({
        ownerEmail: OWNER,
        id: view.id,
        mail: { to: ['not-an-address'], subject: 'x', text: 'y' },
      }),
    ).rejects.toThrow(ValidationError);
  });
});
