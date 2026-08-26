# protocol-access — Deep Dive

> Real mail-protocol client access: a **POP3S retrieval server** (:995) and **authenticated SMTP
> submission** (:465 implicit TLS / :587 STARTTLS) so any standard mail app — iOS Mail
> ("Other → **POP**"), Outlook, Thunderbird — can read and send a platform mailbox with the user's
> normal address + password. Users get their settings from webmail **Settings → "Use in other mail
> apps"**. Capability **CAP-MBX §4.14**; code ids SYS-PROTO-001 (submission) / SYS-PROTO-002 (POP3).
> IMAP is **not** implemented (SYS-PROTO-003 remains future work).
>
> Package `@email-platform/protocol-access` — `services/protocol-access/`. Deps: `smtp-server`,
> `mailparser`, `@email-platform/domain-core` (+ dev `nodemailer` for the submission tests).
> Deployed as the compose service **`protocol`** (`deploy/docker/Dockerfile.protocol` → tsx
> `src/daemon.ts`).

---

## 1. Architecture in one paragraph

The daemon is a **stateless protocol edge**, deliberately the same shape as the :25 inbound MX
daemon: it terminates TLS and speaks POP3/SMTP, but every durable operation — credential checks,
maildrop listings, message bytes, deletions, sends — is an HTTP POST to webmail's secret-gated
`/api/protocol/*` endpoints (header `x-protocol-secret`, value `PROTOCOL_SECRET` falling back to
`INBOUND_SECRET`). Webmail stays the **sole mailbox writer** (its `FileMailboxRepo` is load-once
per process; a second writer would race whole-file rewrites), and it is the only process that can
rebuild RFC 822 wire text, because raw inbound bytes are never retained — only parsed
`StoredMessage`s + the attachment blob store.

```
mail app ──POP3S :995 / SMTP :465/:587 (TLS)──▶ protocol daemon ──HTTP + x-protocol-secret──▶ webmail
                                                                    /api/protocol/auth        (credential check)
                                                                    /api/protocol/pop3/list   (maildrop + sizes)
                                                                    /api/protocol/pop3/message(RFC822 synthesis)
                                                                    /api/protocol/pop3/delete (DELE commit → Trash)
                                                                    /api/protocol/submit      (sendComposed/reply)
```

## 2. Source map — daemon side (`services/protocol-access/`)

| File                                        | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/submission.ts`                  | Unchanged Result-typed submission policy: From parses, auth user parses, ≥1 recipient, recipient cap, per-recipient parse, size cap, **domain-level From/auth alignment** (anti-spoof).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/application/pop3.ts`                   | `Pop3Session` — socket-free, line-driven, RFC 1939-conformant: message numbers are 1-based positions in the **login snapshot and never renumber**; deleted numbers answer `-ERR message deleted`; `CAPA` (TOP, USER, UIDL, RESP-CODES, PIPELINING) in both phases; `LIST [n]`/`UIDL [n]`/`STAT`/`RETR`/`TOP n k`/`DELE`/`RSET`/`NOOP`; RETR/TOP are **byte-stuffed**; PASS acquires the per-maildrop `MaildropLocks` lock (`-ERR [IN-USE]` when held); **QUIT runs a real UPDATE phase** — `store.deleteMany(markedIds)` before goodbye; `release()` frees the lock and MUST be called by the transport on every close path.                                                                    |
| `src/ports/outbound/store.ts`               | `MaildropMessage { id (= UIDL, 1–70 printable ASCII), sizeBytes }`; `MailStorePort { list, fetch(→ RFC822 text \| null), deleteMany }`; `Authenticator { verify(user, pass) → mailboxId \| null }`; `MaildropLocks`; `ParsedSubmission` (to/cc/bcc bucketed from envelope + headers, html/text, inReplyTo, base64 attachments); `SubmitPort`; `SubmissionRejectedError` (→ SMTP 5xx, no retry).                                                                                                                                                                                                                                                                                                 |
| `src/adapters/inbound/pop3-server.ts`       | `createPop3Server(deps, opts)` — net/tls line server: buffered CRLF framing with a max-line guard, strictly **in-order command processing** (what makes advertising PIPELINING safe), idle timeout, connection cap, per-IP `AuthThrottle` (growing tarpit after failed PASS; hard block after 8 fails/15 min — even a correct password is refused while blocked), `updateTls()` → `tls.Server.setSecureContext` for cert renewals, lock release on socket close.                                                                                                                                                                                                                                |
| `src/adapters/inbound/submission-server.ts` | `createSubmissionServer(deps, opts)` — `smtp-server` with **mandatory AUTH** (PLAIN/LOGIN; no `authOptional`; insecure auth only via the dev flag), `size` advertised from the policy, recipient cap enforced at RCPT (452), oversize → 552; onData parses with `simpleParser`, validates via `validateSubmission` (550 on policy failure, incl. From misalignment), buckets **envelope recipients** (authoritative) by the To/Cc headers → `{to, cc, bcc}` (envelope-only = bcc; header-only addresses are display-only and never sent to), then `SubmitPort.submit`; `SubmissionRejectedError` → 550, anything else → 451 (client retries). `updateTls()` → `SMTPServer.updateSecureContext`. |
| `src/adapters/inbound/tls-material.ts`      | TLS source ladder: explicit `PROTOCOL_TLS_KEY/CERT` paths → **Caddy's ACME storage** (`PROTOCOL_TLS_CADDY_DIR` = the `caddy/certificates` root of the read-only `caddy_data` mount; issuer dir scanned, host = `PROTOCOL_TLS_HOST ?? MAIL_CLIENT_HOSTNAME`) → null. `watchTlsMaterial` polls (6 h) and hands renewed certs to the listeners' in-place update. `ensureSelfSignedCert` shells out to openssl for the dev/test cert — **no private key is ever committed**.                                                                                                                                                                                                                        |
| `src/adapters/inbound/auth-throttle.ts`     | The shared per-address failure ledger (scrypt verifies cost ~45 ms CPU each — unthrottled brute force is also CPU exhaustion).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/adapters/outbound/webmail-gateway.ts`  | `WebmailGateway` implements `MailStorePort + Authenticator + SubmitPort` over `fetch` with the shared secret; webmail 4xx (≠401) on submit → `SubmissionRejectedError`; reads throw on non-2xx (a webmail outage must NOT look like an empty mailbox — POP3 clients that see an empty maildrop may forget UIDLs).                                                                                                                                                                                                                                                                                                                                                                               |
| `src/adapters/outbound/in-memory.ts`        | Test fakes: `InMemoryMailStore` (seeded raw RFC822, durable deleteMany), `InMemoryAuthenticator`, `InMemoryMaildropLocks`, `CapturingSubmitPort`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/daemon.ts`                             | Composition root: env → `WebmailGateway` + shared locks + policy; resolves TLS (waits in a loop when the Caddy dir is configured but the first cert hasn't been issued yet); binds POP3S + both submission listeners (each disableable via port `0`); logs one greppable `[protocol]` line per event; renewal watcher hot-swaps certs. `PROTOCOL_INSECURE_DEV=true` = local dev: generated self-signed cert + `allowInsecureAuth`.                                                                                                                                                                                                                                                              |

## 3. Source map — webmail side (`apps/webmail/`)

| File                                                                         | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/protocol-secret.ts`                                                     | `authorizeProtocolRequest(request)` — constant-time (`safeEqual`) check of `x-protocol-secret` against `PROTOCOL_SECRET \|\| INBOUND_SECRET`; false when unset.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `lib/protocol-rfc822.ts`                                                     | `synthesizeRfc822(msg, blobs)` — rebuilds wire text with nodemailer's `MailComposer`: From/To/Subject/Date(`receivedAt`)/`Message-ID`(wrapped `messageIdHeader`)/References + In-Reply-To (last reference); HTML bodies (sniffed) become multipart/alternative with a stripped text part; attachments hydrate from the blob store (a missing blob is skipped, never fatal). **Deterministic**: `baseBoundary` is derived from the message id, so the same message always rebuilds to the same bytes — that is the invariant that lets LIST/STAT sizes stay byte-exact for a later RETR across cache evictions, restarts, and processes. |
| `lib/protocol-maildrop.ts`                                                   | The maildrop view: Inbox messages only, oldest-first, capped at `POP3_MAILDROP_LIMIT` (default 500) newest, ids UIDL-charset-guarded. Per-(owner,id) size cache (messages are immutable once filed) + a 32 MiB byte-bounded raw LRU. `deleteMaildropMessages` = `service.trash(id)` per id — **never** `deleteMessage` (that is the recall-guarded Sent-undo path); Trash keeps POP3 deletion reversible in webmail.                                                                                                                                                                                                                    |
| `lib/protocol-submit.ts`                                                     | `fileProtocolSubmission` — re-checks the account is still ACTIVE, sanitizes HTML (`sanitizeEmailHtml`), validates/caps attachments via the shared `decodeAttachments` (30 MiB), blob-stores them into `AttachmentMeta`s, then `service.reply(original, …)` when the client's In-Reply-To matches a stored `messageIdHeader` (phone replies join the webmail thread) else `service.sendComposed` — which forces From to the mailbox owner, DKIM-signs via the shared outbound, files the Sent copy, and relays. `SubmissionInvalidError{status}` marks permanent rejections.                                                             |
| `app/api/protocol/{auth,pop3/list,pop3/message,pop3/delete,submit}/route.ts` | The five secret-gated endpoints. `auth` mirrors the login gate (ACTIVE user + password verify) **plus refuses `mustChangePassword` accounts** (temp admin passwords never unlock protocol access), with one uniform `{ok:false}` for every failure. `submit` maps `SubmissionInvalidError`/domain errors → 4xx (permanent) and everything else → 500 (daemon answers SMTP 451, client retries).                                                                                                                                                                                                                                         |
| `app/mail/settings/mail-apps.tsx` + `page.tsx`                               | The "Use in other mail apps" card: incoming POP3 (host, 995, SSL) / outgoing SMTP (587 STARTTLS or 465), username = email, copy buttons, iPhone walkthrough ("choose the **POP** tab"), and the behavioral notes (Sent copies appear in webmail; app deletions → Trash; temp passwords refused). Host = `MAIL_CLIENT_HOSTNAME` (x-app-env) falling back to the `MAIL_MX` host; without either the card renders a "not enabled on this deployment" state.                                                                                                                                                                                |

## 4. Key flows

**POP3 read** — client connects (TLS handshake with the Caddy-issued cert) → `USER`/`PASS` →
gateway `/auth` (scrypt verify webmail-side; tarpit/block on repeated failure) → maildrop lock →
`/pop3/list` returns `{id, sizeBytes}` rows (webmail synthesizes each new message once to measure
it, then caches the size forever) → `STAT`/`LIST`/`UIDL` answer from the session snapshot → `RETR n`
→ `/pop3/message` returns base64 RFC822 (raw LRU or deterministic rebuild) → session dot-stuffs and
streams it.

**POP3 delete** — `DELE n` only marks in-session; `RSET` unmarks; **`QUIT`** posts the marked ids to
`/pop3/delete`, which trashes them via `MailboxService.trash` (webmail's own write path). A dropped
connection without QUIT deletes nothing (RFC semantics), and the maildrop lock is freed by the
transport's close handler in every case.

**Submission** — mandatory AUTH (same credentials) → MAIL/RCPT (cap at RCPT time) → DATA parsed →
policy gates (size, recipients, **From domain must equal the authenticated user's domain**; the
actual From is then forced to the authenticated mailbox by `sendComposed` regardless) → `/submit`
files it through the composer pipeline: sanitized body, blob-stored attachments, DKIM-signed relay
through postfix, Sent copy, reply-threading when In-Reply-To matches. The mail a user sends from
their phone is indistinguishable from mail sent in webmail — including showing up in webmail Sent.

## 5. TLS strategy

Caddy cannot proxy raw TCP (no layer4 plugin), so the daemon terminates TLS itself — but Caddy
still **owns certificate lifecycle**: the Caddyfile gained a site block for
`{$MAIL_CERT_DOMAIN}` (= `MAIL_HOSTNAME`, default `mail.<PLATFORM_DOMAIN>` — the MX target, whose A
record already exists) that just redirects browsers to webmail; its real job is making Caddy obtain
and renew the Let's Encrypt certificate. The daemon mounts `caddy_data` **read-only**, scans
`caddy/certificates/<issuer>/<host>/<host>.{crt,key}`, waits at startup until the first issuance
lands, and re-reads every 6 h, hot-swapping via `setSecureContext`/`updateSecureContext` without
dropping listeners. Local compose defaults resolve to `mail.localhost`, which Caddy signs with its
internal CA (no ACME spam).

## 6. Deployment & ops

- Compose service `protocol` in `deploy/compose/docker-compose.yml` (the ACTIVE deploy file;
  `docker-compose.prod.yml` carries a parity entry): builds `Dockerfile.protocol`, publishes
  `995/465/587`, mounts `caddy_data:/caddy-certs:ro`, no other volume; `depends_on` webmail+caddy;
  standard `*public-dns` + `*default-logging` anchors.
- **Hostinger panel firewall is default-deny**: `995/tcp`, `587/tcp`, `465/tcp` need explicit
  Accept rules or clients are silently dropped (see `deploy/DEPLOY.md` → "Mail-app protocol
  firewall"). No new DNS: clients use the MX hostname.
- Env: see the service README table. `PROTOCOL_SECRET` is optional (`INBOUND_SECRET` fallback);
  `MAIL_CLIENT_HOSTNAME` reaches webmail via the x-app-env anchor so the settings card and the
  daemon agree.
- Logs: one `[protocol]` line per connect/disconnect/submission/error; auth failures increment
  `protocol_auth_failed_total` webmail-side (plus `protocol_submitted_total`,
  `protocol_pop3_deleted_total`).

## 7. Tests & enforced invariants

Daemon package (`tests/unit/`): `pop3-session.test.ts` (stable numbering after DELE, RSET, UIDL/
TOP/CAPA forms, byte-stuffing incl. `..double`, durable QUIT vs no-mark QUIT, maildrop lock
exclusion + release, phase gating); `pop3-server.test.ts` (real-socket full session, strict
pipelining order, tarpit → hard block even for the right password, overlong-line drop, real TLS
handshake against a generated cert); `submission-server.test.ts` (nodemailer end-to-end: bucketing
envelope-only → bcc, base64-intact attachments, 535 wrong password, unauthenticated refusal, 550
spoofed From, 452 over-cap recipient, 552 oversize, 550 vs 451 error mapping);
`webmail-gateway.test.ts` (endpoint/header/payload contract, base64 decode, 4xx→
`SubmissionRejectedError` vs 401/5xx→plain error, reads throw on outage); `submission.test.ts`
(policy gates). Webmail: `test/protocol-rfc822.test.ts` (byte-determinism, threading headers,
multipart/alternative, attachment inclusion + missing-blob tolerance).

## 8. Risks / gaps / future work

1. **No IMAP** — POP3 semantics only: Inbox-only, no folder sync, no server-side read state (RETR
   deliberately does not mark read; iOS fetching everything would otherwise mark the whole inbox
   read). The settings card says "choose the POP tab" explicitly.
2. **Maildrop cap** — `POP3_MAILDROP_LIMIT` (500 newest Inbox messages) bounds first-login
   synthesis cost; older mail is invisible to POP3 (webmail unaffected).
3. **Password = account password** — no app-passwords yet; a leaked device credential is the
   account credential. (Future: per-device app passwords as a parallel verifier store; the
   `mustChangePassword` refusal already keeps temp passwords out.)
4. **Locks/throttle are in-process** — correct while one daemon instance exists (compose runs
   exactly one); horizontal scaling would need shared state.
5. **Size cache is per-webmail-process** — a webmail restart re-synthesizes on first list (cost,
   not correctness — synthesis is deterministic).
6. **Caddy storage layout is an implicit contract** — the issuer-dir scan tolerates LE/ZeroSSL,
   but a Caddy storage-format change would break cert pickup (the daemon then waits, logging, and
   listeners with an old cert keep serving it).
7. `services/mta` / `services/transport-routing` remain dead code; production submission relays via
   the shared outbound → postfix exactly like webmail sends.
