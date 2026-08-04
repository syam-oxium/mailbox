# external-mailbox — Deep Dive

> Link *other* email addresses the user owns (Gmail, Outlook, Yahoo, iCloud, or any custom IMAP/SMTP server) and read/send their mail live over IMAP/SMTP from inside the webmail — the "use this as my one mailbox" integration. Capability **CAP-INT**; acceptance criterion **SYS-EXT-001**; architecture rules SYS-ARCH-003 (hexagonal, pure domain core), SYS-ENG-002 (in-memory fakes).

Package: `@email-platform/external-mailbox` — `services/external-mailbox/`. This is the **only** service of the three in this cluster with a durable file-backed repo (and therefore the only one using UUID ids). Dependencies: `imapflow ^1.0.164`, `mailparser ^3.9.12`, `nodemailer ^9.0.3` (+ `@email-platform/domain-core`). Consumed by webmail as `platform.externalMail` (`apps/webmail/lib/platform.ts:349-358`, `:482`).

---

## 1. Source map — every file

```
services/external-mailbox/
├── src/
│   ├── domain/external-account.ts                  (219 lines)  entities, presets, folders
│   ├── application/external-mailbox-service.ts     (465 lines)  orchestrator + SWR/LRU caches
│   ├── ports/outbound/external-ports.ts            (78 lines)   repo/connector/oauth ports
│   ├── adapters/outbound/
│   │   ├── imap-smtp-connector.ts                  (410 lines)  the real IMAP/SMTP adapter (pooled)
│   │   ├── oauth-connectors.ts                     (179 lines)  Google/Microsoft OAuth adapters
│   │   ├── account-store.ts                        (86 lines)   InMemory + File repos
│   │   └── system.ts                               (18 lines)   SystemClock, RandomIds
│   └── index.ts                                    (58 lines)   barrel + createExternalMailbox()
└── tests/unit/
    ├── external-mailbox.test.ts                    (626 lines)
    └── oauth-connectors.test.ts                    (63 lines)
```

### `src/domain/external-account.ts`

| Lines | What |
| --- | --- |
| 1–8 | SYS-EXT-001 doc: link an address with an app password (or OAuth), persist an `ExternalMailAccount`, read/send live over IMAP/SMTP; protocol details live behind `ExternalMailConnector`. |
| 11 | `ExternalMailProvider = 'gmail' \| 'outlook' \| 'yahoo' \| 'icloud' \| 'custom'`. |
| 14 | `ExternalAccountStatus = 'connected' \| 'error'`. |
| 16–21 | `MailServerSettings { host, port, secure }` — `secure` = implicit TLS from byte one (993/465); STARTTLS ports (587/143) set it false. |
| 23–30 | `OAuthTokens { accessToken, refreshToken?, expiresAt? (epoch ms), scope? }` — server-side only. |
| 32–39 | `MailCredentials` discriminated union: `{ method:'password', user, pass }` \| `{ method:'oauth', user, tokens }`. XOAUTH2 for oauth accounts. |
| 41–60 | `ExternalMailAccount { id, ownerEmail, provider, accountEmail, displayName, color, status, createdAt: Date, imap, smtp, credentials, error? }`. `credentials` is sensitive and must be stripped before crossing to the client. |
| 62–74 | `ExternalAccountView` — client-safe projection: `id, provider, providerLabel, authMethod, accountEmail, displayName, color, status, error?` — **no** `imap`/`smtp`/`credentials`/`ownerEmail`. |
| 76–89 | `toAccountView(account)` — the stripping function (explicit field-by-field copy; the credential-stripping invariant of the whole service). |
| 92 | `ACCOUNT_COLORS = ['highlight','success','warning','destructive']` — cycled per owner as accounts are added. |
| 95 | `MailAuthMethod = 'oauth' \| 'password'`. |
| 97–107 | `ProviderPreset { provider, label, authMethod, imap?, smtp?, passwordHint? }`. |
| 109–146 | `PROVIDER_PRESETS` (full table in §2). gmail/outlook are `oauth`; yahoo/icloud/custom are `password`; custom has no servers (user supplies both). |
| 148–151 | `providerLabel(provider)`. |
| 153–169 | `ExternalFolder = 'inbox' \| 'starred' \| 'sent' \| 'drafts' \| 'spam' \| 'trash' \| 'archive'`; `EXTERNAL_FOLDERS` label list; folders map to real IMAP mailboxes via RFC 6154 SPECIAL-USE with name heuristics as fallback; `starred` falls back to a flagged-search in INBOX. |
| 171–173 | `isExternalFolder(value)` type guard. |
| 175–199 | `ExternalAddress { name, address }`; `ExternalMessageSummary { uid, subject, from, to?, date, seen }` (uid = IMAP UID, stable per mailbox); `ExternalMessage extends Summary { to, cc, html?, text? }` — `html` is **UNTRUSTED, sanitize before render** (line 193). |
| 201–219 | `OutgoingAttachment { filename, contentType, bytes: Uint8Array }` (bytes travel straight to SMTP, never stored); `OutgoingExternalMail { to, cc?, bcc?, subject, html?, text?, attachments? }`. |

### `src/application/external-mailbox-service.ts` — `ExternalMailboxService`

| Lines | What |
| --- | --- |
| 30–37 | `ExternalMailboxDeps { repo, connector, oauth: MailOAuthConnector[], ids, clock }`. |
| 39–44 | `OAuthProviderStatus { provider, label, configured }` — for rendering connect buttons. |
| 47 | `TOKEN_REFRESH_MARGIN_MS = 2 min` — refresh access tokens this long before stated expiry (clock-skew absorption). |
| 49–64 | Read-cache constants + rationale: `LIST_FRESH_MS = 20 s` (serve as-is), `LIST_STALE_MAX_MS = 15 min` (serve instantly + background refresh), `MESSAGE_TTL_MS = 30 min`, `MESSAGE_NULL_TTL_MS = 30 s` (cache misses briefly so stale links don't hammer IMAP), `MESSAGE_CACHE_MAX = 100` (LRU cap). |
| 66–74 | `ListCacheEntry { at, rows }`, `MessageCacheEntry { at, message \| null }`. |
| 76–88 | `AddAccountInput { ownerEmail, provider, accountEmail, password, displayName?, username?, imap?, smtp? }` — `username` for the rare login≠address case, `imap`/`smtp` required for `custom`. |
| 90–94 | `parseAddress` — `EmailAddress.parse` from domain-core; `ValidationError` with field name on failure. |
| 96–107 | `resolveServers` — preset servers win; custom must supply both hosts or `ValidationError`. |
| 118–123 | Instance caches: `listCache: Map<'<accountId>:<folder>', ListCacheEntry>`, `listRefreshing: Set<key>` (stampede guard), `messageCache: Map<'<accountId>:<folder>:<uid>', MessageCacheEntry>`. |
| 126–137 | `providers()` (all presets, for the add form) and `oauthProviders()` (provider + label + `isConfigured()`). |
| 139–141 | `isOAuthConfigured(provider)`. |
| 143–153 | `beginConnect({ provider, state, redirectUri })` — returns the provider consent URL; throws `ConnectorNotConfiguredError` when unconfigured. |
| 155–206 | `completeConnect({ ownerEmail, provider, code, redirectUri })` — **the OAuth finish**: `exchangeCode` → `{ tokens, accountEmail }` (167–170; error if the provider returned no email); preset must have servers (173–176); looks for an existing account with the same address case-insensitively (178–181) and **reconnects in place** (spread previous + `status:'connected'`, `error:undefined`, fresh oauth credentials — 182–188) instead of duplicating; otherwise builds a new account (`ids.next('extacct')`, display name `"<Label> · <email>"`, colour `ACCOUNT_COLORS[existing.length % 4]` — 189–201). Then **verify-then-persist**: `connector.verify(account)` (203) before `repo.put` (204); returns the stripped view (205). |
| 208–249 | `addAccount(input)` — **password path**: rejects oauth-preset providers with "Connect … with its sign-in button" (214–218); validates address + non-empty password (219–220); resolves servers (221); rejects duplicates per owner, case-insensitive (223–226); builds account (`displayName` defaults to address, login user defaults to address — 228–244); **verify-then-persist** (246–247): a failed IMAP/SMTP login stores nothing, so the list never contains dead accounts. |
| 251–257 | `listAccounts(ownerEmail)` — owner-scoped, sorted by `createdAt` ascending (stable sidebar order), mapped through `toAccountView`. |
| 259–262 | `getAccount` — `owned()` + view. |
| 264–275 | `removeAccount` — `owned()` then `repo.remove`; **purges both caches** by key prefix `<accountId>:` (268–274). |
| 277–307 | `listFolder({ ownerEmail, id, folder='inbox', limit=30 })` — `ownedFresh` (289) then the SWR ladder: fresh (≤20 s) → cached rows (296); stale (≤15 min) → cached rows **plus** `refreshListInBackground` (297–300); cold → blocking pull via `withStatusTracking` and cache write (302–306). |
| 309–329 | `refreshListInBackground` — no-op if a refresh for the key is already in flight (317); fire-and-forget `withStatusTracking(listFolder)`, updating the cache on success, swallowing failure (`.catch(() => undefined)` — the stale entry stays; status tracking already persisted the error), always clearing the in-flight flag. |
| 331–373 | `readMessage({ ownerEmail, id, folder='inbox', uid })` — cache hit honoured within `MESSAGE_TTL_MS` (or `MESSAGE_NULL_TTL_MS` for cached nulls) (345–349); miss fetches via `withStatusTracking(fetchMessage)` (351–353); **LRU discipline** = delete-then-set to move the key to the back of Map iteration order, then evict from the front past `MESSAGE_CACHE_MAX` (354–360); on a found message, **seen-patching**: the cached listing for that folder gets `seen:true` stamped on the matching uid row (361–371) so list rows agree instantly with the server-side `\Seen` flag the open just set. |
| 375–397 | `sendFromAccount({ ownerEmail, id, mail })` — `ownedFresh`; ≥1 recipient and a non-blank `html` or `text` required (383–386); every to/cc/bcc address re-validated via `parseAddress`, subject trimmed (387–393); send via `withStatusTracking` (394); **invalidates `\<id>:sent`** so the provider's Sent folder shows the new message next visit (396). |
| 399–403 | `oauthConnector(provider)` — find in `deps.oauth` or `NotFoundError`. |
| 405–412 | `owned({ ownerEmail, id })` — `NotFoundError` when missing; `PermissionDeniedError('cannot use another user's account')` on owner mismatch. Every per-account operation goes through this. |
| 414–445 | `ownedFresh` — **token refresh gate**: password accounts pass through (425); an oauth account whose `expiresAt` is within `TOKEN_REFRESH_MARGIN_MS` of now (426–429) gets `refresh(tokens)` and the refreshed account **persisted before** the connector dials (431–438); a failed refresh (revoked grant) persists `status:'error'`, `error:'Sign-in expired — reconnect this account from Settings.'` and throws that message (439–444). |
| 447–464 | `withStatusTracking(account, op)` — success clears a previous `error` status back to `connected` (454–456); failure persists `status:'error'` with the error message (or a provider-label fallback) and **rethrows** (458–463). This is how the sidebar/settings error badges stay truthful. |

### `src/ports/outbound/external-ports.ts`

| Lines | What |
| --- | --- |
| 12–17 | `ExternalAccountRepo { put, get, listByOwner, remove }` — one file/table across all users. |
| 19–40 | `ExternalMailConnector { verify, listFolder, fetchMessage, send }` — implementations must throw `Error`s whose messages are safe to show verbatim. |
| 42–62 | `MailOAuthConnector { provider, isConfigured(), authorizeUrl, exchangeCode, refresh }` — the "sign in with…" adapter; `isConfigured` gates the whole flow so the UI can show a "set up credentials" state instead of dead buttons. |
| 64–70 | `ConnectorNotConfiguredError` — thrown when a connector method runs unconfigured. |
| 72–78 | `Clock`, `IdGenerator`. |

### `src/adapters/outbound/imap-smtp-connector.ts` — `ImapSmtpConnector` (full account)

**Folder resolution (lines 14–47).**
- `SPECIAL_USE` (15–22): the RFC 6154 SPECIAL-USE flag per non-inbox section — `starred → \Flagged`, `sent → \Sent`, `drafts → \Drafts`, `spam → \Junk`, `trash → \Trash`, `archive → \All`. This is what well-behaved servers (Gmail/Outlook/Yahoo/iCloud) advertise on `LIST`.
- `NAME_HINTS` (25–31): case-insensitive mailbox-name fallbacks for servers that don't advertise SPECIAL-USE — `sent: ['sent items','sent mail','sent messages','sent']`, `drafts: ['drafts','draft']`, `spam: ['junk e-mail','junk email','junk','spam','bulk mail']`, `trash: ['deleted items','deleted messages','trash','bin','deleted']`, `archive: ['all mail','archive','archives']`. (`starred` has no name hints — its fallback is the flagged-search, below.)
- `resolveMailboxPath(boxes, folder)` (34–47): `inbox` short-circuits to `'INBOX'` (35); otherwise try SPECIAL-USE match first (36–38), then each name hint against **both** the path's leaf segment (split on the server's `delimiter`, default `/`) and the full path, lower-cased (39–45); `null` when the server simply has no such mailbox.

**Error mapping — `friendlyError(err, account, host)` (49–69).** Maps raw socket/protocol failures to user-showable text: `authenticationFailed`/`EAUTH` → "Sign-in expired — reconnect…" for oauth accounts vs. "Sign-in failed — check the address and password. This provider requires an app password…" for password accounts (55–60); `ENOTFOUND`/`EAI_AGAIN` → "Could not find the mail server `<host>` — check the host name." (62–64); `ECONNREFUSED`/`ETIMEDOUT`/`ESOCKET` → "Could not reach `<host>` — check the port and your network/firewall." (65–67); anything else passes its own message through or gets a generic "Connection to `<host>` failed" (68). These strings surface verbatim in the UI error card and settings badges.

**Parsing helpers (71–90).** `toAddress` (71–73) normalizes optional name/address; `toDate(...candidates)` (76–85) copes with imapflow's `string | Date` envelope dates, falling back to `new Date(0)`; `parsedAddresses` (87–90) flattens mailparser `AddressObject | AddressObject[]`.

**Warm IMAP pool (92–220).** Rationale comment (92–99): a fresh IMAP dial + login costs ~1 s to Gmail and the old code paid it on *every* list load and message open; instead a small pool of warm authenticated connections per account is reused — only the first read pays the handshake, the rest are just the fetch (~100–300 ms).
- `PooledImap { client, lastUsed, usable, busy }` (101–106). `busy` guarantees an op never shares a connection (imapflow is single-command per connection), so concurrent list+detail use separate pooled connections.
- **Module-level globals**: `IMAP_POOL = Map<string, PooledImap[]>` (108), `MAX_CONNS_PER_ACCOUNT = 3` (109), `IMAP_IDLE_MS = 4 min` (110).
- **Mailbox-layout cache**: `BOX_CACHE` (115) with `BOX_CACHE_TTL_MS = 5 min` (116); `listBoxesCached(key, client)` (118–124) avoids re-paying the `LIST` round trip on every non-inbox view/open (a layout almost never changes).
- `imapPoolKey(account)` (127–129) = `` `${imap.host}:${imap.port}:${credentials.user}` `` — **deliberately excludes the token/password**, so an OAuth access-token refresh does NOT invalidate already-open authenticated sessions (line 126 comment).
- `newImapClient(account)` (131–144): `ImapFlow` with the account's host/port/secure and **XOAUTH2 auth for oauth credentials** (`{ user, accessToken }`) vs `{ user, pass }` for password accounts (138–141); `logger:false`.
- Reaper (146–163): a single module-level `setInterval` (60 s, `unref`'d) started lazily by `startImapReaper()`; drops non-busy connections idle past `IMAP_IDLE_MS` or marked unusable, logging out (falling back to `close()`); never reaps an in-flight (`busy`) connection; deletes empty pool keys.
- `acquireImap(account)` (166–195): reuse an idle usable connection (`!busy && usable && client.usable`, marking it busy — 172–176); else open+connect a new pooled one under the cap, with `close`/`error` listeners flipping `usable=false` (177–190); else (pool saturated — rare) a **one-shot overflow** connection outside the pool (191–194).
- `releaseImap` (198–205): pooled → `busy=false`, `lastUsed=now`; one-shot → logout/close.
- `discardImap` (208–220): mark unusable, un-busy, splice out of the pool (deleting empty keys), logout/close — a failed connection is never reused.

**`withImap(account, op)` — retry-once (229–255).** A two-attempt loop: acquire (failures map through `friendlyError` — 236–240); run `op`, release on success (241–244); on failure discard the connection and — **only if the connection was a REUSED warm one and this was attempt 1** — `continue` to retry once on a fresh connection (245–250), because a reused socket may have been dropped server-side while idle; a *freshly opened* connection failing is a real error (bad creds / server down) and throws `friendlyError` immediately. Line 253–254 is an unreachable safety throw.

**SMTP (257–268).** `smtpTransport(account)` — one-shot nodemailer transport per send (sends are infrequent); `type:'OAuth2', user, accessToken` for oauth vs plain `user/pass` (263–267).

**Operations (270–409).**
- `verify(account)` (271–281): IMAP login (an empty `withImap` op) **and** `transport.verify()` SMTP login, so a saved account is known-good for both reading and sending; SMTP errors map through `friendlyError` with the SMTP host; transport always closed.
- `listFolder` (283–300): resolve path (inbox skips the `LIST` entirely — 288–290); missing mailbox → `[]` for everything except `starred`, which **falls back to a `{ flagged: true }` UID search in INBOX** (294–298; starring *is* just `\Flagged` on most servers).
- `listRange(client, path, limit, search?)` (302–343): `getMailboxLock` (309); empty mailbox → `[]` (311–313); range = last `limit` UIDs of the search result joined by commas, or the sequence range `` `${max(1, total-limit+1)}:*` `` (315–322); fetches `{ uid, envelope, flags, internalDate }` (325–329), builds summaries (`'(no subject)'` fallback, `seen` from the `\Seen` flag — 330–337), sorts newest-first (339), releases the lock in `finally` (341). |
- `fetchMessage(account, folder, uid)` (345–381): path resolution with `starred → 'INBOX'` fallback (352–353, its rows come from the flagged search there); `fetchOne` by UID with `source` (357–361); `null` when gone (362); `simpleParser(msg.source)` (363); **marks `\Seen` on the server** (`messageFlagsAdd`, failure swallowed — 365); returns the parsed message preferring parsed fields over envelope (366–376), `seen: true`. |
- `send(account, mail)` (383–409): `sendMail` with From = `{ name: displayName, address: accountEmail }` (387), conditional cc/bcc/html/text, attachments mapped to `Buffer.from(bytes)` (394–402); errors map through `friendlyError` (SMTP host); transport closed in `finally`. |

### `src/adapters/outbound/oauth-connectors.ts` (full account)

| Lines | What |
| --- | --- |
| 8–11 | `MailOAuthConfig { clientId?, clientSecret? }` — supplied by the deployment (env). |
| 18–25 | `ProviderSpec { provider, authEndpoint, tokenEndpoint, scope, authExtras }` — static per-provider OAuth details; the scopes are the IMAP/SMTP (XOAUTH2) grants. |
| 27–35 | `GOOGLE` spec: auth `https://accounts.google.com/o/oauth2/v2/auth`, token `https://oauth2.googleapis.com/token`, scope `openid email https://mail.google.com/` (`https://mail.google.com/` is Google's IMAP/SMTP XOAUTH2 scope; `openid email` yields the address via id_token without an extra API call), **`authExtras: { access_type:'offline', prompt:'consent' }`** — both required to force Google to return a refresh token. |
| 37–44 | `MICROSOFT` spec: `login.microsoftonline.com/common/oauth2/v2.0/{authorize,token}`, scope `openid email offline_access https://outlook.office365.com/IMAP.AccessAsUser.All https://outlook.office365.com/SMTP.Send`; no extras (offline_access is in-scope). |
| 46–52 | `TokenResponse { access_token, refresh_token?, expires_in?, scope?, id_token? }`. |
| 55–68 | `emailFromIdToken(idToken)` — base64url-decodes the JWT payload (no signature verification — the token came directly from the provider's token endpoint over TLS) and returns `email ?? preferred_username ?? ''`; any parse failure → `''`. |
| 75–155 | `OAuthMailConnector` — one class shared by both providers, differing only in spec (mirrors the external-calendar connector pattern). `isConfigured()` = both id and secret present (85–87); `assertConfigured` throws `ConnectorNotConfiguredError` (89–91). `authorizeUrl` (93–103) builds the consent URL: client_id, redirect_uri, `response_type=code`, scope, state, plus spec extras. `tokenRequest` (105–118) POSTs form-encoded params with client id+secret; non-OK → `Error('token request failed (<status>)')`. **`toTokens(json, previous?)` (120–128): providers often omit the refresh token on renewals — `refreshToken: json.refresh_token ?? previous?.refreshToken` keeps the one already held**; `expiresAt = Date.now() + expires_in*1000` when given. `exchangeCode` (130–144): `grant_type=authorization_code`, returns `{ tokens, accountEmail: emailFromIdToken(id_token) }`. `refresh(tokens)` (146–154): requires a refresh token ("no refresh token — reconnect the account"), `grant_type=refresh_token`, threads the previous tokens into `toTokens` so the refresh token survives. |
| 158–165 | `googleMailConnector(config)` / `microsoftMailConnector(config)` factories. |
| 168–179 | `mailOAuthFromEnv(env)` — builds both from `GOOGLE_MAIL_CLIENT_ID`/`GOOGLE_MAIL_CLIENT_SECRET` and `OUTLOOK_MAIL_CLIENT_ID`/`OUTLOOK_MAIL_CLIENT_SECRET`. Connectors exist regardless; they're just unconfigured (and the UI disables their buttons) until the env is set. |

### `src/adapters/outbound/account-store.ts`

| Lines | What |
| --- | --- |
| 7–22 | `InMemoryExternalAccountRepo` — a `Map<string, ExternalMailAccount>`; used by tests and the demo/local profile. |
| 24–34 | `StoredAccount = Omit<ExternalMailAccount,'createdAt'> & { createdAt: string }`; `toJson`/`fromJson` convert the single Date field to/from ISO. |
| 36–86 | `FileExternalAccountRepo` — see §5. |

### `src/adapters/outbound/system.ts`

| Lines | What |
| --- | --- |
| 4–8 | `SystemClock`. |
| 10–18 | `RandomIds` — `` `${prefix}-${randomUUID()}` ``. Doc comment (11–13): "Never use a sequential counter for persisted records — it resets on restart and collides with already-stored ids." (The deliberate contrast with shared-mailbox/contacts' `SequentialIds`.) |

### `src/index.ts`

| Lines | What |
| --- | --- |
| 1–27 | Barrel: domain, service (+ `AddAccountInput`, `OAuthProviderStatus`), ports (+ `ConnectorNotConfiguredError`), both repos, `ImapSmtpConnector`, the three oauth factory exports, `SystemClock`/`RandomIds`. |
| 45–58 | `createExternalMailbox(overrides?)` — defaults: **in-memory repo**, real `ImapSmtpConnector`, `mailOAuthFromEnv(process.env)`, `RandomIds`, `SystemClock`. The webmail composition root overrides `repo` with the durable file repo (§5). Returns `{ service, repo }`. |

---

## 2. Domain model

### `ExternalMailAccount` (server-side, sensitive) vs `ExternalAccountView` (client-safe)

| Field | Account (domain 46–60) | View (domain 63–74) |
| --- | :-: | :-: |
| `id` | ✅ | ✅ |
| `ownerEmail` | ✅ | ❌ stripped |
| `provider` / `providerLabel` | ✅ / derived | ✅ / ✅ |
| `authMethod` | via `credentials.method` | ✅ (drives "Reconnect" vs re-enter password UI) |
| `accountEmail`, `displayName`, `color`, `status`, `error?` | ✅ | ✅ |
| `createdAt` | ✅ (Date) | ❌ |
| `imap` / `smtp` (`MailServerSettings`) | ✅ | ❌ stripped |
| `credentials` (`MailCredentials`) | ✅ **passwords/tokens** | ❌ stripped |

`toAccountView` (domain:77–89) is the only crossing point; the test "never sends credentials or servers in the view" (tests:163–170) enforces it, and the webmail app additionally re-maps views onto hand-rolled client VMs (`apps/webmail/lib/external-mail-types.ts`) so client components never even import the service package.

### `PROVIDER_PRESETS` (domain:109–146)

| Provider | Label | Auth | IMAP | SMTP | Password hint |
| --- | --- | --- | --- | --- | --- |
| gmail | Gmail | **oauth** | imap.gmail.com:993 TLS | smtp.gmail.com:465 TLS | — |
| outlook | Outlook / Hotmail | **oauth** | outlook.office365.com:993 TLS | smtp.office365.com:587 STARTTLS | — |
| yahoo | Yahoo Mail | password | imap.mail.yahoo.com:993 TLS | smtp.mail.yahoo.com:465 TLS | "Generate an app password under Yahoo Account Security." |
| icloud | iCloud Mail | password | imap.mail.me.com:993 TLS | smtp.mail.me.com:587 STARTTLS | "Create an app-specific password at appleid.apple.com." |
| custom | Other (IMAP/SMTP) | password | user-supplied | user-supplied | "Your mailbox password, or an app password…" |

Invariants: oauth-preset providers are rejected by `addAccount` (service:214–218) — they *must* use the sign-in flow; `custom` without both servers is a `ValidationError` (service:103–106); one account per (owner, address) case-insensitively (service:223–226), with `completeConnect` treating a match as a reconnect-in-place (service:178–188); `ACCOUNT_COLORS` cycle by the owner's account count (service:195, 234).

### Folders

`ExternalFolder` (domain:159) = the 7 standard sections mirroring the primary mailbox nav; each resolves to a real IMAP mailbox via SPECIAL-USE → name-hints → null (connector:34–47); `starred` alone degrades to a flagged-message search in INBOX (connector:294–298, 352–353).

---

## 3. Application logic

**Verify-then-persist (both add paths).** `addAccount` (service:213–249) and `completeConnect` (service:160–206) both call `connector.verify(account)` — a real IMAP login *plus* SMTP login (connector:271–281) — *before* `repo.put`. Failed verification stores nothing (tests:172–177, 284–296), so the account list never contains dead entries. `completeConnect` also proves IMAP actually works post-consent because a tenant can have IMAP disabled even after OAuth consent (service:156–158 doc).

**Reconnect-in-place.** `completeConnect` matching an existing address updates that record's credentials/status in place, keeping the id, colour, and display name — no duplicates (service:178–188; test tests:255–282 asserts same id, single account, `status` restored to `connected`, `error` cleared).

**`ownedFresh` token refresh.** Every read/send path (`listFolder`, `readMessage`, `sendFromAccount`) resolves the account through `owned` (existence + ownership: service:405–412) then `ownedFresh` (service:419–445): oauth tokens within 2 min of expiry are refreshed and persisted *before* the connector dials; a dead refresh token persists `status:'error'` with the reconnect message and throws. Tests: refresh-and-persist incl. the connector receiving the refreshed account (tests:298–330); dead-token → error status + "reconnect" (tests:332–357).

**SWR list cache.** Per `<accountId>:<folder>`: ≤20 s fresh → instant; ≤15 min stale → instant + deduped background refresh; older → blocking pull (service:283–307, 309–329). Failures during background refresh keep the stale rows (and persist the error via status tracking) rather than breaking a render that already succeeded. Tests: fresh-hit (448–457), stale-instant-then-refresh (459–474), cold-blocks (476–487), per-folder isolation (489–495).

**LRU message cache + seen-patching.** Bodies are immutable → 30-min TTL, 100-entry LRU (delete-then-set re-ordering, evict from Map-iteration front: service:354–360); nulls cached 30 s (stale links don't hammer IMAP). After a successful open (which set `\Seen` server-side, connector:365), the cached folder listing has that row patched `seen:true` (service:361–371) so the list and the server agree without a refetch. Tests: body cached (497–511), null-TTL (513–527), seen-patch (529–542).

**Send.** Recipient/body validation, per-address re-parse, then `connector.send`; the `\<id>:sent` list-cache entry is invalidated because the provider's Sent folder just gained a message (service:375–397; test 544–558). `withStatusTracking` wraps every connector op: success clears a stale error status; failure persists it and rethrows (service:447–464; tests 387–419).

## 4. Ports & adapters

| Port | Real adapter | Fake/test adapter |
| --- | --- | --- |
| `ExternalAccountRepo` (ports:12–17) | `FileExternalAccountRepo` (account-store:41–86) | `InMemoryExternalAccountRepo` (account-store:7–22) |
| `ExternalMailConnector` (ports:24–40) | `ImapSmtpConnector` (imap-smtp-connector:228–410) | `FakeConnector` (tests:18–56) |
| `MailOAuthConnector` (ports:49–62) | `OAuthMailConnector` via `googleMailConnector`/`microsoftMailConnector` (oauth-connectors:75–165) | `FakeOAuth` (tests:58–85) |
| `Clock` / `IdGenerator` (ports:72–78) | `SystemClock` / `RandomIds` (system.ts) | `FixedClock` / `SeqIds` (tests:87–104) |

Inbound: none — webmail server actions and the two OAuth route handlers call the service directly.

## 5. Persistence ("DB") schema

The **only durable store** in this three-service cluster: `FileExternalAccountRepo` (account-store:41–86).

- **Location**: `<dir>/external-mail-accounts.json` (constructor joins the dir: account-store:45–47). Webmail wires `dir = EXTERNAL_MAIL_STORE_DIR || <IDENTITY_STORE_DIR>/external-mail` (`apps/webmail/lib/platform.ts:353–357`); with neither set (demo/local) the in-memory repo is used instead.
- **Format**: one JSON array of `StoredAccount` for **all users** — `ExternalMailAccount` with `createdAt` as an ISO string (account-store:24–34). Owner scoping is a `filter` on read (`listByOwner`, account-store:78–80).
- **Mode 0600** (account-store:64) — the file **contains cleartext app passwords and OAuth access/refresh tokens** inside `credentials`; owner-only permissions are the protection.
- **Atomic writes + writeChain**: every persist writes `<file>.tmp` then `fs.rename` (account-store:63–65), and all writes are serialized through a promise `writeChain` (account-store:43, 60–68) so concurrent puts can't interleave or torn-write.
- **Whole-file read/write** on every op (account-store:49–58, 70–85) — deliberate: "accounts are few and mutated rarely" (account-store:39). Missing file reads as `[]` (ENOENT swallowed, account-store:54–56); `remove` only rewrites when something was actually removed (account-store:81–85).
- **Ids**: `RandomIds` UUIDs (`extacct-<uuid>`, system.ts:14–18) — required because sequential counters reset on restart and would collide with persisted ids (system.ts:11–13).

Example records (shape as written to disk; values illustrative):

```jsonc
// password account (yahoo)
{
  "id": "extacct-6f0e2a9c-4d1b-4b7e-9c2f-8a1d3e5b7c90",
  "ownerEmail": "me@acme.com",
  "provider": "yahoo",
  "accountEmail": "personal@yahoo.com",
  "displayName": "personal@yahoo.com",
  "color": "highlight",
  "status": "connected",
  "createdAt": "2026-08-04T09:15:00.000Z",
  "imap": { "host": "imap.mail.yahoo.com", "port": 993, "secure": true },
  "smtp": { "host": "smtp.mail.yahoo.com", "port": 465, "secure": true },
  "credentials": {
    "method": "password",
    "user": "personal@yahoo.com",
    "pass": "app-password-in-cleartext"          // ← why the file is 0600
  }
}

// oauth account (gmail)
{
  "id": "extacct-1b9c7d2e-33aa-4f00-8d2b-0c4e6f8a1234",
  "ownerEmail": "me@acme.com",
  "provider": "gmail",
  "accountEmail": "personal@gmail.com",
  "displayName": "Gmail · personal@gmail.com",
  "color": "success",
  "status": "connected",
  "createdAt": "2026-08-04T09:20:00.000Z",
  "imap": { "host": "imap.gmail.com", "port": 993, "secure": true },
  "smtp": { "host": "smtp.gmail.com", "port": 465, "secure": true },
  "credentials": {
    "method": "oauth",
    "user": "personal@gmail.com",
    "tokens": {
      "accessToken": "ya29.…",
      "refreshToken": "1//0g…",                  // kept across refreshes (oauth-connectors:124)
      "expiresAt": 1780650000000,                // epoch ms; refreshed 2 min early
      "scope": "openid email https://mail.google.com/"
    }
  }
}
```

An account in error state additionally carries `"status": "error", "error": "Sign-in expired — reconnect this account from Settings."`.

## 6. UI flow (apps/webmail)

- **Composition** (`lib/platform.ts:349–358`): `createExternalMailbox` with the file repo when a store dir resolves; comment notes the store "holds mail passwords/tokens, so it lives next to the identity data (0600)". OAuth connectors default from env and stay disabled until `GOOGLE_MAIL_`/`OUTLOOK_MAIL_CLIENT_ID+SECRET` are set.
- **Client-safety layer**: `lib/external-mail-types.ts` defines hand-rolled VMs (`ExternalAccountVM`, `ExternalFolderKey`/`EXTERNAL_FOLDER_NAV`, provider option + oauth provider VMs) because client components must never import the service package (its adapters pull `node:fs` into the browser bundle); `lib/external-mail-vm.ts` maps service views → VMs server-side.
- **Sidebar** (`app/mail/layout.tsx:33–35` → `components/external-accounts-nav.tsx`): "Other accounts" group — one entry per account (colour dot from `ACCOUNT_COLORS`, error badge when `status==='error'`), and the 7 standard folder links (`/mail/accounts/<id>?f=<key>`) expanded under the open account (nav:116–147); a "+" links to Settings. Hidden until the first account exists (nav:63).
- **Live account page** (`app/mail/accounts/[id]/page.tsx`): `force-dynamic`; resolves the account (`getAccount`, 43–46 → 404); folder from `?f=` via `isExternalFolder` (48–50); **list + open message fetched concurrently** (`Promise.all`, 61–74) — the doc comment notes the warm pool makes this cost max(list, detail) instead of the sum. A folder-load failure renders the "Couldn't reach `<provider>`" error card with the `friendlyError` text and a Settings link (100–114), and suppresses the detail pane (78–79). Sent/Drafts rows lead with "To …" (52, 131–136). Message HTML renders through `SafeHtml` (sanitizes — 211–213). Reply pre-fills `Re:` subject + the sender (218–229).
- **Compose** (`app/mail/accounts/[id]/external-compose.tsx`): Compose/Reply buttons open the SAME docked rich composer as the primary mailbox via compose-context, passing `{ external: { accountId, accountEmail } }` (29–37) so From switches to the external address.
- **Server actions** (`lib/external-mail-actions.ts`): `addExternalAccount` (42–76) parses the form (provider allowlist, custom server triples via `serverFrom` 18–24), calls `addAccount`, revalidates the whole `/mail` layout (sidebar lives there); `removeExternalAccount` (79–89); `sendExternalMail` (110–154) — same FormData contract as the primary `sendMail` plus `accountId`, comma/semicolon recipient split (27–32), **`sanitizeEmailHtml` on the body before send** (123), a regex-built plain-text alternative (`textAlternative`, 92–102), attachments streamed as `Uint8Array` straight to SMTP (127–134, never stored).
- **OAuth begin** (`app/api/mail/connect/[provider]/route.ts`): GET; gmail/outlook only (10); login required (39); unconfigured provider bounces to Settings with `?mailError=not_configured` (45–49); `redirectUri` built by `externalUrl` (never from `request.url` — 51–52); anti-CSRF `state = crypto.randomUUID()` stored in the httpOnly `ep_mailcx_state` cookie as `<provider>:<state>`, SameSite=Lax, 600 s, Secure per `SESSION_COOKIE_SECURE`/NODE_ENV (53–65); redirects to `beginConnect`'s consent URL.
- **OAuth callback** (`app/api/mail/connect/[provider]/callback/route.ts`): verifies `state` against the cookie (`cookieState !== `${provider}:${state}`` → `state_mismatch`, 56–58); surfaces provider-side errors with `error_description` (e.g. Microsoft AADSTS codes) capped at 260 chars as `mailError=declined&mailErrorDetail=…` (50–55); rebuilds the byte-identical `redirectUri` (60–61); `completeConnect` → back to Settings with `?mailConnected=<email>` or `connect_failed` + detail (63–75); state cookie always cleared (40–44).
- **Settings manager** (`app/mail/settings/page.tsx` + `external-accounts.tsx`): page maps accounts/providers/oauth-providers to VMs and translates the `mailError` param via `MAIL_ERRORS` (declined / not_configured / state_mismatch / connect_failed / unknown_provider) into the notice banner. `ExternalAccountsManager` renders: the notice (96–109); the linked-account list with error badge, **Reconnect** link (`/api/mail/connect/<provider>`, only for `status==='error' && authMethod==='oauth'` — 141–149), Open inbox, and Remove (150–166); the "Sign in with Google/Microsoft" buttons with inline SVG brand marks, disabled with "(set up credentials)" when unconfigured (171–204); and the manual IMAP/SMTP form — provider select (password presets only), email, password (+ preset hint), display name, and the custom host/port/TLS grid shown only when `needsServers` (206–292).

## 7. Tests & enforced invariants

`tests/unit/external-mailbox.test.ts` (626 lines) — fakes: `FakeConnector` (counts verify/list/fetch, records sends, failure switches), `FakeOAuth` (canned tokens/email, refresh counter, `failRefresh`), `FixedClock` (auto-advances 1 s per `now()`, manual `advance`), `SeqIds`.

| Block | Enforces |
| --- | --- |
| addAccount password (133–209) | preset server resolution + stored credentials; oauth providers rejected to the sign-in button; **view carries no credentials/imap/smtp/ownerEmail**; failed verify stores nothing; custom requires servers / accepts explicit ones; invalid address, empty password, case-duplicate all rejected. |
| OAuth connect (212–357) | provider-configured reporting; consent URL carries state; completeConnect verifies + persists preset servers + oauth credentials; **reconnect-in-place** (same id, one account, error cleared); failed post-consent verify stores nothing; **expired token refreshed + persisted before dialing** (connector sees the fresh token); dead refresh token → `status:'error'` + "reconnect" message. |
| ownership (360–385) | listAccounts owner-scoped; cross-user remove → `PermissionDeniedError`; missing id → `NotFoundError`; owned remove works. |
| inbox + status tracking (387–420) | success clears a persisted error; failure persists `status:'error'` with the message and rethrows. |
| folders (422–436) | folder defaults to inbox and passes through to the connector for list and read. |
| read cache (438–559) | fresh hit skips connector; stale served instantly then background-refreshed; cold blocks; per-folder keys; message bodies cached; null cached briefly then re-checked; **seen-patch on the cached listing**; send invalidates the Sent listing. |
| sendFromAccount (561–626) | recipient/subject trimming + validation; HTML + attachments pass through; empty body and empty/malformed recipients rejected. |

`tests/unit/oauth-connectors.test.ts` (63 lines): Google consent URL host/scope/`access_type=offline`/`prompt=consent`/state/redirect (10–28); Microsoft IMAP+SMTP scopes + `offline_access` (30–43); unconfigured → `ConnectorNotConfiguredError` (45–51); `mailOAuthFromEnv` reads the `GOOGLE_MAIL_`/`OUTLOOK_MAIL_` variables (53–62).

The `ImapSmtpConnector` itself (pool, retry-once, folder resolution, friendlyError) has **no unit tests** — it is exercised only against live servers.

## 8. Risks / gaps

1. **Module-level IMAP pool globals** — `IMAP_POOL`, `BOX_CACHE`, and the reaper interval (connector:108–163) live at module scope, not on the class instance. Multiple `ImapSmtpConnector` instances share them (mostly fine), but they also survive as long as the module does; in Next.js dev/HMR the module can be re-evaluated, orphaning old pools with open sockets until their reaper (also orphaned) fires — or never, if the interval was collected. The pool is also unbounded across *accounts* (3 per account, no global cap).
2. **Pool entries are never proactively invalidated on account removal or credential change** — the key excludes the token by design (connector:126–129), which is right for token refresh, but a *removed* account's warm connections stay authenticated up to 4 min of idle; a changed password keeps serving the old session until the server drops it.
3. **Cleartext credentials on disk** — the 0600 JSON holds app passwords and refresh tokens (§5). Filesystem permissions are the only protection; no at-rest encryption, and the whole multi-user account list is one file.
4. **Dormant OAuth until env is set** — the Gmail/Outlook connect buttons render disabled ("set up credentials") until `GOOGLE_MAIL_CLIENT_ID`/`GOOGLE_MAIL_CLIENT_SECRET` and `OUTLOOK_MAIL_CLIENT_ID`/`OUTLOOK_MAIL_CLIENT_SECRET` are supplied (oauth-connectors:168–179; settings UI 187–197). Easy to mistake for a bug.
5. **Service-instance caches assume one process** — the SWR/LRU caches (service:118–123) are per-service-instance; horizontal scaling would give each node its own view (bounded staleness only, but seen-patching and Sent-invalidation don't propagate).
6. **`emailFromIdToken` doesn't verify the JWT signature** (oauth-connectors:55–68) — acceptable because the token arrives directly from the provider's token endpoint over TLS, but worth stating.
7. **No connector unit tests** (§7) — folder-resolution heuristics, retry-once, and friendlyError mappings are untested; regressions there only show up against live providers.
8. **`listRange` non-search path fetches by sequence numbers** (`${total-limit+1}:*`, connector:321) while summaries carry UIDs — correct as written (fetch returns `uid`), but interleaved expunges between `exists` and `fetch` can shift the window; a UID-range fetch would be more robust.
