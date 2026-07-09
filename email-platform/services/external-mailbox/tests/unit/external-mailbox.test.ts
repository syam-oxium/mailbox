import { describe, expect, it } from 'vitest';
import { NotFoundError, PermissionDeniedError, ValidationError } from '@email-platform/domain-core';
import {
  ExternalMailboxService,
  InMemoryExternalAccountRepo,
  type AddAccountInput,
  type ExternalMailAccount,
  type ExternalMailConnector,
  type ExternalFolder,
  type ExternalMailProvider,
  type ExternalMessage,
  type ExternalMessageSummary,
  type MailOAuthConnector,
  type OAuthTokens,
  type OutgoingExternalMail,
} from '../../src/index';

class FakeConnector implements ExternalMailConnector {
  verifyCalls = 0;
  listCalls = 0;
  fetchCalls = 0;
  sent: { account: ExternalMailAccount; mail: OutgoingExternalMail }[] = [];
  failVerify = false;
  failList = false;
  inbox: ExternalMessageSummary[] = [];
  message: ExternalMessage | null = null;
  lastAccount: ExternalMailAccount | null = null;
  lastFolder: ExternalFolder | null = null;

  async verify(account: ExternalMailAccount): Promise<void> {
    this.verifyCalls += 1;
    this.lastAccount = account;
    if (this.failVerify) throw new Error('Sign-in failed');
  }
  async listFolder(
    account: ExternalMailAccount,
    opts: { folder: ExternalFolder; limit: number },
  ): Promise<ExternalMessageSummary[]> {
    this.lastAccount = account;
    this.lastFolder = opts.folder;
    this.listCalls += 1;
    if (this.failList) throw new Error('Could not reach imap.example.com');
    return this.inbox;
  }
  async fetchMessage(
    _account: ExternalMailAccount,
    folder: ExternalFolder,
  ): Promise<ExternalMessage | null> {
    this.lastFolder = folder;
    this.fetchCalls += 1;
    return this.message;
  }
  async send(account: ExternalMailAccount, mail: OutgoingExternalMail): Promise<void> {
    this.sent.push({ account, mail });
  }
}

class FakeOAuth implements MailOAuthConnector {
  refreshCalls = 0;
  failRefresh = false;
  configured = true;
  exchanged: OAuthTokens = {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    expiresAt: 10_000_000,
  };
  accountEmail = 'personal@gmail.com';

  constructor(readonly provider: ExternalMailProvider = 'gmail') {}

  isConfigured(): boolean {
    return this.configured;
  }
  authorizeUrl({ state, redirectUri }: { state: string; redirectUri: string }): string {
    return `https://consent.example/${this.provider}?state=${state}&redirect_uri=${redirectUri}`;
  }
  async exchangeCode(): Promise<{ tokens: OAuthTokens; accountEmail: string }> {
    return { tokens: this.exchanged, accountEmail: this.accountEmail };
  }
  async refresh(tokens: OAuthTokens): Promise<OAuthTokens> {
    this.refreshCalls += 1;
    if (this.failRefresh) throw new Error('invalid_grant');
    return { ...tokens, accessToken: `access-${this.refreshCalls + 1}`, expiresAt: 10_000_000 };
  }
}

class FixedClock {
  private t = 0;
  advance(ms: number): void {
    this.t += ms;
  }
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
  const oauth = new FakeOAuth('gmail');
  const clock = new FixedClock();
  const service = new ExternalMailboxService({
    repo,
    connector,
    oauth: [oauth, new FakeOAuth('outlook')],
    ids: new SeqIds(),
    clock,
  });
  return { service, repo, connector, oauth, clock };
}

function passwordInput(overrides: Partial<AddAccountInput> = {}): AddAccountInput {
  return {
    ownerEmail: OWNER,
    provider: 'yahoo',
    accountEmail: 'personal@yahoo.com',
    password: 'app-password',
    ...overrides,
  };
}

describe('ExternalMailboxService.addAccount (password providers)', () => {
  it('verifies against the connector, resolves preset servers, and persists', async () => {
    const { service, repo, connector } = makeService();
    const view = await service.addAccount(passwordInput());

    expect(connector.verifyCalls).toBe(1);
    expect(view.accountEmail).toBe('personal@yahoo.com');
    expect(view.providerLabel).toBe('Yahoo Mail');
    expect(view.authMethod).toBe('password');
    const stored = await repo.get(view.id);
    expect(stored?.imap.host).toBe('imap.mail.yahoo.com');
    expect(stored?.smtp.host).toBe('smtp.mail.yahoo.com');
    expect(stored?.credentials).toEqual({
      method: 'password',
      user: 'personal@yahoo.com',
      pass: 'app-password',
    });
  });

  it('rejects OAuth providers — they must use the sign-in flow', async () => {
    const { service, repo } = makeService();
    await expect(
      service.addAccount(passwordInput({ provider: 'gmail', accountEmail: 'p@gmail.com' })),
    ).rejects.toThrow('sign-in button');
    await expect(
      service.addAccount(passwordInput({ provider: 'outlook', accountEmail: 'p@live.com' })),
    ).rejects.toThrow('sign-in button');
    expect(await repo.listByOwner(OWNER)).toHaveLength(0);
  });

  it('never sends credentials or servers in the view', async () => {
    const { service } = makeService();
    const view = await service.addAccount(passwordInput());
    expect(view).not.toHaveProperty('credentials');
    expect(view).not.toHaveProperty('imap');
    expect(view).not.toHaveProperty('smtp');
    expect(view).not.toHaveProperty('ownerEmail');
  });

  it('stores nothing when verification fails', async () => {
    const { service, repo, connector } = makeService();
    connector.failVerify = true;
    await expect(service.addAccount(passwordInput())).rejects.toThrow('Sign-in failed');
    expect(await repo.listByOwner(OWNER)).toHaveLength(0);
  });

  it('rejects a custom provider without server settings', async () => {
    const { service } = makeService();
    await expect(
      service.addAccount(passwordInput({ provider: 'custom', accountEmail: 'me@corp.io' })),
    ).rejects.toThrow(ValidationError);
  });

  it('accepts a custom provider with explicit servers', async () => {
    const { service, repo } = makeService();
    const view = await service.addAccount(
      passwordInput({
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
    await expect(service.addAccount(passwordInput({ accountEmail: 'nope' }))).rejects.toThrow(
      ValidationError,
    );
    await expect(service.addAccount(passwordInput({ password: '' }))).rejects.toThrow(
      ValidationError,
    );
    await service.addAccount(passwordInput());
    await expect(service.addAccount(passwordInput())).rejects.toThrow('already connected');
  });
});

describe('OAuth connect (sign in with Google/Microsoft)', () => {
  it('reports provider configuration for the connect buttons', () => {
    const { service, oauth } = makeService();
    oauth.configured = false;
    expect(service.oauthProviders()).toEqual([
      { provider: 'gmail', label: 'Gmail', configured: false },
      { provider: 'outlook', label: 'Outlook / Hotmail', configured: true },
    ]);
    expect(service.isOAuthConfigured('outlook')).toBe(true);
  });

  it('beginConnect returns the provider consent URL with state and redirect', () => {
    const { service } = makeService();
    const url = service.beginConnect({
      provider: 'gmail',
      state: 'xyz',
      redirectUri: 'https://app/cb',
    });
    expect(url).toContain('state=xyz');
    expect(url).toContain('consent.example/gmail');
  });

  it('completeConnect verifies IMAP/SMTP and persists an oauth account with preset servers', async () => {
    const { service, repo, connector } = makeService();
    const view = await service.completeConnect({
      ownerEmail: OWNER,
      provider: 'gmail',
      code: 'code-1',
      redirectUri: 'https://app/cb',
    });

    expect(connector.verifyCalls).toBe(1);
    expect(view.accountEmail).toBe('personal@gmail.com');
    expect(view.authMethod).toBe('oauth');
    const stored = await repo.get(view.id);
    expect(stored?.imap.host).toBe('imap.gmail.com');
    expect(stored?.credentials).toEqual({
      method: 'oauth',
      user: 'personal@gmail.com',
      tokens: { accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: 10_000_000 },
    });
  });

  it('reconnecting the same address updates tokens in place instead of duplicating', async () => {
    const { service, repo, oauth } = makeService();
    const first = await service.completeConnect({
      ownerEmail: OWNER,
      provider: 'gmail',
      code: 'code-1',
      redirectUri: 'https://app/cb',
    });
    await repo.put({ ...(await repo.get(first.id))!, status: 'error', error: 'expired' });

    oauth.exchanged = { accessToken: 'access-9', refreshToken: 'refresh-9' };
    const second = await service.completeConnect({
      ownerEmail: OWNER,
      provider: 'gmail',
      code: 'code-2',
      redirectUri: 'https://app/cb',
    });

    expect(second.id).toBe(first.id);
    expect(await repo.listByOwner(OWNER)).toHaveLength(1);
    const stored = await repo.get(first.id);
    expect(stored?.status).toBe('connected');
    expect(stored?.error).toBeUndefined();
    expect(stored?.credentials).toMatchObject({
      method: 'oauth',
      tokens: { accessToken: 'access-9' },
    });
  });

  it('stores nothing when post-consent verification fails', async () => {
    const { service, repo, connector } = makeService();
    connector.failVerify = true;
    await expect(
      service.completeConnect({
        ownerEmail: OWNER,
        provider: 'gmail',
        code: 'code-1',
        redirectUri: 'https://app/cb',
      }),
    ).rejects.toThrow('Sign-in failed');
    expect(await repo.listByOwner(OWNER)).toHaveLength(0);
  });

  it('refreshes an expired access token before dialing and persists the new tokens', async () => {
    const { service, repo, connector, oauth } = makeService();
    const view = await service.completeConnect({
      ownerEmail: OWNER,
      provider: 'gmail',
      code: 'code-1',
      redirectUri: 'https://app/cb',
    });
    // Force the stored token to be expired relative to the fake clock.
    const stored = (await repo.get(view.id))!;
    await repo.put({
      ...stored,
      credentials: {
        method: 'oauth',
        user: stored.accountEmail,
        tokens: { accessToken: 'old', refreshToken: 'refresh-1', expiresAt: 1 },
      },
    });

    await service.listFolder({ ownerEmail: OWNER, id: view.id });

    expect(oauth.refreshCalls).toBe(1);
    const after = await repo.get(view.id);
    expect(after?.credentials).toMatchObject({
      method: 'oauth',
      tokens: { accessToken: 'access-2' },
    });
    // The connector was handed the refreshed account, not the stale one.
    expect(connector.lastAccount?.credentials).toMatchObject({
      method: 'oauth',
      tokens: { accessToken: 'access-2' },
    });
  });

  it('marks the account error with a reconnect message when the refresh token is dead', async () => {
    const { service, repo, oauth } = makeService();
    const view = await service.completeConnect({
      ownerEmail: OWNER,
      provider: 'gmail',
      code: 'code-1',
      redirectUri: 'https://app/cb',
    });
    const stored = (await repo.get(view.id))!;
    await repo.put({
      ...stored,
      credentials: {
        method: 'oauth',
        user: stored.accountEmail,
        tokens: { accessToken: 'old', refreshToken: 'refresh-1', expiresAt: 1 },
      },
    });
    oauth.failRefresh = true;

    await expect(service.listFolder({ ownerEmail: OWNER, id: view.id })).rejects.toThrow(
      'reconnect',
    );
    const after = await repo.get(view.id);
    expect(after?.status).toBe('error');
    expect(after?.error).toContain('reconnect');
  });
});

describe('ownership', () => {
  it('scopes listAccounts to the owner and blocks cross-user access', async () => {
    const { service } = makeService();
    const mine = await service.addAccount(passwordInput());
    await service.addAccount(
      passwordInput({ ownerEmail: 'other@acme.com', accountEmail: 'o@yahoo.com' }),
    );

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
    const view = await service.addAccount(passwordInput());
    await service.removeAccount({ ownerEmail: OWNER, id: view.id });
    expect(await repo.get(view.id)).toBeNull();
  });
});

describe('inbox + status tracking', () => {
  it('lists the inbox and clears a previous error on success', async () => {
    const { service, repo, connector } = makeService();
    const view = await service.addAccount(passwordInput());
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

    const rows = await service.listFolder({ ownerEmail: OWNER, id: view.id });
    expect(rows).toHaveLength(1);
    const after = await repo.get(view.id);
    expect(after?.status).toBe('connected');
    expect(after?.error).toBeUndefined();
  });

  it('marks the account error (persisted) when the pull fails, and rethrows', async () => {
    const { service, repo, connector } = makeService();
    const view = await service.addAccount(passwordInput());
    connector.failList = true;
    await expect(service.listFolder({ ownerEmail: OWNER, id: view.id })).rejects.toThrow(
      'Could not reach',
    );
    const after = await repo.get(view.id);
    expect(after?.status).toBe('error');
    expect(after?.error).toContain('Could not reach');
  });
});

describe('folders', () => {
  it('defaults to inbox and passes the requested folder through to the connector', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(passwordInput());

    await service.listFolder({ ownerEmail: OWNER, id: view.id });
    expect(connector.lastFolder).toBe('inbox');

    await service.listFolder({ ownerEmail: OWNER, id: view.id, folder: 'sent' });
    expect(connector.lastFolder).toBe('sent');

    await service.readMessage({ ownerEmail: OWNER, id: view.id, folder: 'trash', uid: 4 });
    expect(connector.lastFolder).toBe('trash');
  });
});

describe('read cache (stale-while-revalidate)', () => {
  const row = (uid: number, seen = false): ExternalMessageSummary => ({
    uid,
    subject: `msg ${uid}`,
    from: { name: 'Ada', address: 'ada@partner.com' },
    date: new Date(uid * 1000),
    seen,
  });
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('serves a fresh listing from cache without hitting the connector', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(passwordInput());
    connector.inbox = [row(1)];

    const first = await service.listFolder({ ownerEmail: OWNER, id: view.id });
    const second = await service.listFolder({ ownerEmail: OWNER, id: view.id });
    expect(connector.listCalls).toBe(1);
    expect(second).toEqual(first);
  });

  it('serves a stale listing instantly and refreshes it in the background', async () => {
    const { service, connector, clock } = makeService();
    const view = await service.addAccount(passwordInput());
    connector.inbox = [row(1)];
    await service.listFolder({ ownerEmail: OWNER, id: view.id });

    clock.advance(60_000); // past fresh, within the stale window
    connector.inbox = [row(2), row(1)];
    const stale = await service.listFolder({ ownerEmail: OWNER, id: view.id });
    expect(stale.map((r) => r.uid)).toEqual([1]); // instant: the cached rows
    await flush(); // let the background refresh land
    expect(connector.listCalls).toBe(2);

    const next = await service.listFolder({ ownerEmail: OWNER, id: view.id });
    expect(next.map((r) => r.uid)).toEqual([2, 1]); // refreshed for the next render
  });

  it('blocks on the provider only when the cache is truly cold (very old)', async () => {
    const { service, connector, clock } = makeService();
    const view = await service.addAccount(passwordInput());
    connector.inbox = [row(1)];
    await service.listFolder({ ownerEmail: OWNER, id: view.id });

    clock.advance(20 * 60_000); // beyond the stale window
    connector.inbox = [row(3)];
    const rows = await service.listFolder({ ownerEmail: OWNER, id: view.id });
    expect(rows.map((r) => r.uid)).toEqual([3]); // waited for the live pull
    expect(connector.listCalls).toBe(2);
  });

  it('separate folders cache separately', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(passwordInput());
    await service.listFolder({ ownerEmail: OWNER, id: view.id });
    await service.listFolder({ ownerEmail: OWNER, id: view.id, folder: 'sent' });
    expect(connector.listCalls).toBe(2);
  });

  it('caches message bodies — reopening a message never re-fetches', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(passwordInput());
    connector.message = {
      ...row(7, true),
      to: [],
      cc: [],
      text: 'body',
    };

    const a = await service.readMessage({ ownerEmail: OWNER, id: view.id, uid: 7 });
    const b = await service.readMessage({ ownerEmail: OWNER, id: view.id, uid: 7 });
    expect(connector.fetchCalls).toBe(1);
    expect(b).toEqual(a);
  });

  it('briefly caches a missing message so stale links do not re-query the provider', async () => {
    const { service, connector, clock } = makeService();
    const view = await service.addAccount(passwordInput());
    connector.message = null;

    expect(await service.readMessage({ ownerEmail: OWNER, id: view.id, uid: 9 })).toBeNull();
    expect(await service.readMessage({ ownerEmail: OWNER, id: view.id, uid: 9 })).toBeNull();
    expect(connector.fetchCalls).toBe(1); // second null came from the cache

    clock.advance(60_000); // null TTL is short — a later visit re-checks the server
    connector.message = { ...row(9, true), to: [], cc: [], text: 'arrived late' };
    const found = await service.readMessage({ ownerEmail: OWNER, id: view.id, uid: 9 });
    expect(found?.text).toBe('arrived late');
    expect(connector.fetchCalls).toBe(2);
  });

  it('patches the cached listing to seen after a message is opened', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(passwordInput());
    connector.inbox = [row(7), row(6)];
    await service.listFolder({ ownerEmail: OWNER, id: view.id });

    connector.message = { ...row(7, true), to: [], cc: [], text: 'body' };
    await service.readMessage({ ownerEmail: OWNER, id: view.id, uid: 7 });

    const rows = await service.listFolder({ ownerEmail: OWNER, id: view.id });
    expect(connector.listCalls).toBe(1); // still served from cache
    expect(rows.find((r) => r.uid === 7)?.seen).toBe(true);
    expect(rows.find((r) => r.uid === 6)?.seen).toBe(false);
  });

  it('sending invalidates the cached Sent listing', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(passwordInput());
    await service.listFolder({ ownerEmail: OWNER, id: view.id, folder: 'sent' });
    await service.listFolder({ ownerEmail: OWNER, id: view.id, folder: 'sent' });
    expect(connector.listCalls).toBe(1);

    await service.sendFromAccount({
      ownerEmail: OWNER,
      id: view.id,
      mail: { to: ['ada@partner.com'], subject: 'x', text: 'y' },
    });
    await service.listFolder({ ownerEmail: OWNER, id: view.id, folder: 'sent' });
    expect(connector.listCalls).toBe(2);
  });
});

describe('sendFromAccount', () => {
  it('validates recipients and sends through the connector', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(passwordInput());
    await service.sendFromAccount({
      ownerEmail: OWNER,
      id: view.id,
      mail: { to: [' ada@partner.com '], subject: ' Hi ', text: 'Hello there' },
    });
    expect(connector.sent).toHaveLength(1);
    expect(connector.sent[0]!.mail.to).toEqual(['ada@partner.com']);
    expect(connector.sent[0]!.mail.subject).toBe('Hi');
  });

  it('passes rich HTML bodies and attachments through to the connector', async () => {
    const { service, connector } = makeService();
    const view = await service.addAccount(passwordInput());
    await service.sendFromAccount({
      ownerEmail: OWNER,
      id: view.id,
      mail: {
        to: ['ada@partner.com'],
        subject: 'Rich',
        html: '<p>Hello <strong>there</strong></p>',
        text: 'Hello there',
        attachments: [
          { filename: 'a.txt', contentType: 'text/plain', bytes: new Uint8Array([104, 105]) },
        ],
      },
    });
    const sent = connector.sent[0]!.mail;
    expect(sent.html).toContain('<strong>');
    expect(sent.attachments?.[0]?.filename).toBe('a.txt');
  });

  it('rejects a message with no body at all', async () => {
    const { service } = makeService();
    const view = await service.addAccount(passwordInput());
    await expect(
      service.sendFromAccount({
        ownerEmail: OWNER,
        id: view.id,
        mail: { to: ['ada@partner.com'], subject: 'x' },
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('rejects empty and malformed recipients', async () => {
    const { service } = makeService();
    const view = await service.addAccount(passwordInput());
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
