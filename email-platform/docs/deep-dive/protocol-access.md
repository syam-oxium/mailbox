# protocol-access — Deep Dive

> Classic mail-protocol client access, modeled: authenticated SMTP **submission** policy validation (anti-spoof From-alignment, recipient/size caps) and a line-driven, socket-free **POP3** retrieval session. README labels it **CAP-MBX §4.14 (client access)** with acceptance criterion **SYS-MBX-007**; the code self-identifies as **SYS-PROTO-001/002/003** — ids that do not exist in the traceability matrix (§8.5). Package: `@email-platform/protocol-access`, at `services/protocol-access/`.

**Wiring status up front:** nothing outside `services/protocol-access/` imports this package (grep-verified across `apps/`, `services/`, `packages/`, `tests/`). There is no socket server, no TLS, and no IMAP despite the README. The product's actual "client access" is the webmail HTTP surface; the actual submission enforcement is the webmail server actions + mailbox service. See §6.

---

## 1. Source map

All paths relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/protocol-access/`.

### `src/domain/submission.ts` (45 lines) — SMTP submission validation

| Lines | Item | Account |
| --- | --- | --- |
| 1 | imports | `EmailAddress`, `ok`/`err`, `ValidationError`, `Result` from `@email-platform/domain-core` — validation is Result-typed, never thrown. |
| 4–9 | `SubmissionPolicy` | `recipientsPerMessageCap`, `maxMessageBytes`, `enforceFromAlignment` (if true, the From domain must equal the authenticated user's domain — the anti-spoofing rule, comment 7). |
| 11–16 | `SubmissionEnvelope` | `authenticatedUser` (full email of the submitting principal), `from`, `to[]`, `sizeBytes`. |
| 18–45 | `validateSubmission(env, policy)` | Sequential gates, first failure wins, each an `err(new ValidationError(...))`: <br>1. `from` must parse (22–23: `'Invalid From address'`). <br>2. `authenticatedUser` must parse (25–26: `'Invalid authenticated user'`). <br>3. At least one recipient (28: `'No recipients'`). <br>4. `to.length <= recipientsPerMessageCap` (29–31: `'Too many recipients'`). <br>5. Every recipient must parse (32–34: `` `Invalid recipient ${r}` ``). <br>6. `sizeBytes <= maxMessageBytes` (35–37: `'Message exceeds size limit'`). <br>7. If `enforceFromAlignment`: lower-cased From-domain must equal the authenticated user's domain (38–43: `'From domain not aligned with authenticated user'`). <br>Success → `ok(true)` (44). Note alignment is **domain-level**, not full-address — `alice@acme.com` may submit as `ceo@acme.com` (§8.4). |

### `src/application/pop3.ts` (93 lines) — the POP3 session machine

| Lines | Item | Account |
| --- | --- | --- |
| 3 | `Phase` | `'authorization' \| 'transaction' \| 'closed'` — the RFC 1939 states (UPDATE is collapsed into QUIT, and nothing durable happens there, §8.1). |
| 10–20 | `Pop3Session` | Socket-free by design: "Drive it line-by-line; it returns the response string the transport adapter would write back" (comment 5–9). Supports USER/PASS/STAT/LIST/RETR/DELE/RSET/QUIT. State: `phase`, `user`, `mailboxId`, `messages[]` (loaded once at login), `deleted: Set<uid>` (session-local deletion marks). Deps: `MailStorePort` + `Authenticator` (17–20). |
| 22–24 | `greeting()` | `'+OK POP3 server ready'` — the banner a transport adapter would emit on connect. |
| 26–88 | `command(line)` | Tokenizes on whitespace; verb upper-cased (27–28). **AUTHORIZATION** (30–48): `USER` stores the name and answers `+OK` (31–34 — never validated at this step, per protocol); `PASS` calls `auth.verify(user, pass)` — `null` → `-ERR invalid credentials`, else stores the mailboxId, **loads the full message list once** via `store.list(id)` (39), enters TRANSACTION and reports the count (36–42); `QUIT` closes (43–46); anything else `-ERR command not allowed in AUTHORIZATION` (47). **TRANSACTION** (50–85): computes `live = messages minus deleted` fresh per command (51 — the source of the renumbering divergence, §8.2), then: `STAT` → `+OK <count> <octets>` (53–56); `LIST` → multi-line `n size` listing terminated by `.` (57–62); `RETR n` → `+OK <size> octets\r\n<raw>\r\n.` or `-ERR no such message` (63–68); `DELE n` → adds the message's **uid** to the deleted set, `+OK marked for deletion` (69–74); `RSET` → clears the set (76–77); `QUIT` → closes with `+OK <n> messages deleted, bye` — **without deleting anything from the store** (79–81, §8.1); unknown → `-ERR unknown command` (82–83). **CLOSED**: everything → `-ERR session closed` (87). |
| 90–92 | `isClosed()` | Phase check for a transport loop's disconnect condition. |

### `src/ports/outbound/store.ts` (15 lines) — ports

| Lines | Item | Account |
| --- | --- | --- |
| 1–5 | `StoredMessage` | The POP3 view of a message: `uid: number`, `sizeBytes: number`, `raw: string` (full RFC 822 text). Deliberately unrelated to the mailbox service's richer `StoredMessage`. |
| 8–10 | `MailStorePort` | **Read-only**: `list(mailboxId): Promise<StoredMessage[]>`. Comment says "used by the POP3/IMAP adapters (Doc-1 SYS-PROTO-002/003)" — no IMAP consumer exists. **There is no delete method**, which is why DELE can never be durable (§8.1). |
| 13–15 | `Authenticator` | `verify(user, pass): Promise<string \| null>` — returns the resolved mailbox id. |

### `src/adapters/outbound/in-memory.ts` (24 lines) — the only adapters

| Lines | Item | Account |
| --- | --- | --- |
| 3–12 | `InMemoryMailStore` | `Map<mailboxId, StoredMessage[]>` with a chainable `seed()`; `list` returns a shallow copy. |
| 14–24 | `InMemoryAuthenticator` | `Map<lower-cased user, {pass, mailboxId}>` with chainable `add()`; `verify` is a **plain-text string comparison** (22) — a test fake, not a credential store (§8.6). |

### `src/index.ts` (4 lines)

Re-exports the domain, the session, the port types, and both fakes — the complete public surface.

### Tests

`tests/unit/protocol.test.ts` (76 lines) — see §7.

### Other files

`README.md` — claims CAP-MBX §4.14 (client access), acceptance criterion SYS-MBX-007, and "IMAP/POP/authenticated SMTP submission policy gating"; §8.5 details every way that diverges from the code. `package.json` / `tsconfig.json` / `vitest.config.ts` — standard.

---

## 2. Domain model

### SubmissionPolicy / SubmissionEnvelope (`domain/submission.ts:4–16`)

| Field | Type | Invariant / meaning |
| --- | --- | --- |
| `recipientsPerMessageCap` | `number` | Hard per-message recipient ceiling. |
| `maxMessageBytes` | `number` | Hard size ceiling (caller-measured; the function trusts `sizeBytes`). |
| `enforceFromAlignment` | `boolean` | Domain-level From ↔ authenticated-user alignment (anti-spoof). |
| `authenticatedUser` | `string` | Must itself be a valid address — a malformed principal fails validation (25–26). |
| `from` / `to[]` | `string` | All must pass `EmailAddress.parse` (length, control-char, structure rules — `packages/domain-core/src/email-address.ts:16–35`). |
| `sizeBytes` | `number` | Compared raw; no encoding-overhead math here (that lives in the MTA attachment policy). |

Result type: `Result<true, ValidationError>` — composable, no exceptions.

### Pop3Session state (`application/pop3.ts:11–15`)

| Field | Type | Invariant |
| --- | --- | --- |
| `phase` | `Phase` | Monotonic: authorization → transaction → closed (QUIT from either active phase). |
| `user` | `string` | Whatever USER supplied; meaningful only until PASS. |
| `mailboxId` | `string \| null` | Set on successful PASS. |
| `messages` | `StoredMessage[]` | Snapshot loaded **once** at PASS (39); mail arriving mid-session is invisible (correct POP3 semantics). |
| `deleted` | `Set<number>` | Marks by **uid** (not by list position), so RSET and re-listing are stable; cleared by RSET; consulted by every TRANSACTION command via `live` (51). Never flushed to the store (§8.1). |

### Port-level StoredMessage (`ports/outbound/store.ts:1–5`)

`uid` (stable per message), `sizeBytes` (advertised in STAT/LIST/RETR), `raw` (the full text RETR emits). An adapter bridging the real mailbox would need to render `StoredMessage` (mailbox domain) → RFC 822 text; no such adapter exists.

---

## 3. Application logic

### `validateSubmission(env, policy)` — submission.ts:18–45 (SYS-PROTO-001)
Gate order and messages as tabled in §1. Design notes / edge cases:
- **Fail-fast, single error:** a submission with several problems reports only the first gate tripped.
- **Alignment is domain-level** (38–43): full-address spoofing *within* the domain is allowed by design (shared/service addresses), cross-domain From is blocked when the flag is on. Case-insensitive on both sides.
- With `enforceFromAlignment: false`, any parseable From passes — the policy object is where a deployment's posture lives.
- Nothing here rate-limits or checks per-day volume; that belongs to the deliverability service's send-limits model.

### `Pop3Session` — pop3.ts:10–93 (SYS-PROTO-002)
Full command-by-command behavior in §1. The semantics worth calling out:

- **Message numbering is 1-based over the `live` list, recomputed per command** (51, 64, 70). After `DELE 1`, the former message 2 becomes message 1 for subsequent RETR/DELE/LIST/STAT. RFC 1939 instead keeps message numbers **stable** for the whole session and merely marks them deleted — this implementation diverges (§8.2). The unit test bakes the divergent behavior in (`STAT` → `+OK 1 20` after deleting message 1, protocol.test.ts:65–66).
- **DELE marks by uid** (73), so the marks themselves are immune to renumbering, and `RSET` restores everything exactly (76–77).
- **QUIT does not enter a real UPDATE phase:** it reports how many messages were marked (`+OK ${deleted.size} messages deleted, bye`, 81) but `MailStorePort` has no delete, so the marks evaporate with the session object — deletion is non-durable by construction (§8.1).
- **Errors are protocol-shaped**, never thrown: bad credentials, out-of-range indices, wrong-phase commands, and unknown verbs all return `-ERR …` strings, so a transport adapter can pipe responses verbatim.
- **Multi-line responses** (LIST, RETR) are CRLF-joined and dot-terminated per protocol (57–62, 67); byte-stuffing of lines beginning with `.` in RETR bodies is **not** implemented (§8.3).
- Missing entirely: `TOP`, `UIDL`, `NOOP`, `APOP`/`AUTH`, `CAPA`, `STLS` (§8.3).

---

## 4. Ports & adapters

### Ports (`src/ports/outbound/store.ts`)

| Port | Lines | Methods | Purpose |
| --- | --- | --- | --- |
| `MailStorePort` | 8–10 | `list(mailboxId): Promise<StoredMessage[]>` | Read-only mailbox access for retrieval sessions. **No delete / no write** — the port cannot express POP3 UPDATE semantics. |
| `Authenticator` | 13–15 | `verify(user, pass): Promise<string \| null>` | Credential check resolving to a mailbox id. |

(The submission validator takes plain values and needs no port.)

### Adapters — **in-memory only**

| Adapter | Lines (in-memory.ts) | Implements | Notes |
| --- | --- | --- | --- |
| `InMemoryMailStore` | 3–12 | `MailStorePort` | Seedable map; shallow-copy list. Test fake. |
| `InMemoryAuthenticator` | 14–24 | `Authenticator` | Plain-text password map, case-insensitive usernames. Test fake — never a production credential store. |

No socket/TLS transport adapter, no adapter over the real mailbox service or its `FileMailboxRepo`, no bridge to the identity-directory credential store (`FileCredentialStore`). Every one of those would be required before this package could serve a real POP3 client.

---

## 5. Persistence ("DB") schema

**This platform has no database — and this service has no durable adapter at all; only in-memory fakes exist.** There is no store file path pattern, no env var, no record on disk, no atomic-write machinery. `InMemoryMailStore`'s map and `InMemoryAuthenticator`'s credential map live for the process lifetime only, and the `Pop3Session`'s `deleted` set is even shorter-lived (per session object).

Where the equivalent durable data actually lives in the product:

- **Messages** — per-user mailbox JSON documents written by `FileMailboxRepo` (`<MAILBOX_STORE_DIR>/<safeName(email)>.json`; see `docs/deep-dive/mailbox.md` §5). A real `MailStorePort` adapter would `list()` from there (rendering raw RFC 822 text from `StoredMessage` fields) — and the port would need a `delete`/`markDeleted` extension for DELE to mean anything.
- **Credentials** — the identity store's `credentials.json` (`FileCredentialStore`, wired at `apps/webmail/lib/platform.ts:294–296`). A real `Authenticator` would verify against it (hashed, not plain-text).

Production vs tests: there is no production composition; the unit test composes `Pop3Session` over the two fakes directly (protocol.test.ts:52–58).

---

## 6. UI flow — where this service is (NOT) wired

**`@email-platform/protocol-access` has zero importers outside its own package** (grep across the repo). Concretely:

- **No POP3 (or IMAP) endpoint exists in any deployment artifact.** `deploy/compose/docker-compose.prod.yml` exposes webmail (HTTP), the inbound SMTP daemon (:25 via the `inbound` container, lines 88–96) and Postfix for outbound — no 110/995/143/993 listener anywhere. `Pop3Session` has no transport adapter to run behind even if a port were opened.
- **No SMTP submission endpoint uses `validateSubmission`.** The product's only "submission" surfaces are webmail server actions (`sendMail`/`submitReply` in `apps/webmail/lib/mail-actions.ts:102–184`), which enforce their own rules (auth via session, non-empty recipients, sanitized HTML body, 25 MB encoded attachment cap) and call `MailboxService.sendComposed`/`reply` directly. From-spoofing is structurally prevented there by a different mechanism: the sender is always `platform.mailbox`'s owner — the session cookie's email (`apps/webmail/lib/platform.ts:590–597`, `services/mailbox/src/application/mailbox-service.ts:310, 443`) — so there is no client-supplied From at all. The MSA-style policy knobs modeled here (recipient caps, message-size caps, alignment toggle) have no production counterpart.
- **The inbound daemon** (`services/inbound-security/src/daemon.ts`) is a *server-to-server* MX listener, not authenticated submission; it does not consult this package either.
- Retrieval in the product is the webmail read path: `app/mail/[folder]/page.tsx` → `platform.mailbox.listFolder/getThread` (see `docs/deep-dive/mailbox.md` §6) — not POP3.

So: this package is the specified protocol-access *model* (per ADR-0003's labeled-fakes convention); the deployed client access is HTTPS webmail only. Standing up real POP3 would require: a socket/TLS server adapter driving `Pop3Session` line-by-line, a `MailStorePort` adapter over the mailbox store (+ a delete extension), an `Authenticator` over `FileCredentialStore`, and a compose/firewall port opening.

---

## 7. Tests & enforced invariants

| Test file | Invariants locked in |
| --- | --- |
| `tests/unit/protocol.test.ts` (76) | **Submission (SYS-PROTO-001)** — policy `{cap 3, 1000 bytes, alignment on}`: an aligned, in-cap submission passes (13–24); a spoofed From (`ceo@bank.com` from `alice@acme.com`) is rejected, and a 4-recipient submission over the cap of 3 is rejected (26–48). **POP3 (SYS-PROTO-002)** (51–69): greeting is `+OK`; USER/PASS against the seeded store logs in and reports `2 messages`; `STAT` returns exact count+octets (`+OK 2 32`); `RETR 1` returns the message text; `DELE 1` marks; a following `STAT` shows `+OK 1 20` — **locking in both the session-local deletion view and the renumbering behavior**; QUIT closes and `isClosed()` flips (67–68). Bad credentials → `-ERR` (71–75). |

Not covered (and therefore unprotected): RSET restoring marks, RETR/DELE out-of-range errors, wrong-phase command rejection, QUIT-from-authorization, the closed-phase response, the size-limit and invalid-recipient submission gates, and — most importantly — any durability of DELE (there is none to test).

Traceability note: `docs/traceability/matrix.yaml` contains **no SYS-PROTO-*** entries at all (grep confirms); this package's evidence hangs off SYS-MBX-007 per its README, which the matrix backs with *mailbox* settings/signature tests instead. See §8.5.

---

## 8. Risks, gaps, TODOs

1. **POP3 DELE is session-local only — never durable.** `DELE` adds to an in-object `Set` (pop3.ts:73); `QUIT` prints a count and discards the session (79–81); `MailStorePort` has no delete method to flush to (store.ts:8–10). A client that "deletes" mail sees it reappear next session. Fixing this needs a port extension (`delete(mailboxId, uids)` or `commit(deleted)`), an UPDATE step in `QUIT`, and a durable adapter.
2. **Message renumbering diverges from RFC 1939.** `live` is recomputed per command (51), so message numbers shift after a DELE within the same session; the RFC keeps numbers stable and merely marks deleted messages unavailable. A real client interleaving `LIST`/`DELE n`/`RETR n` can retrieve or delete the wrong message. The unit test currently *asserts* the divergent behavior (protocol.test.ts:65–66), so fixing it means updating the test too.
3. **Protocol surface is minimal:** no `UIDL` (clients rely on it for "leave mail on server" dedupe), no `TOP`, `NOOP`, `CAPA`, `APOP`/`AUTH`, `STLS`; RETR does not dot-stuff body lines beginning with `.` (67) — a message containing a bare `.` line would prematurely terminate the response at a real client.
4. **Submission alignment is domain-level only** (submission.ts:38–43): any authenticated user can submit as any *other address in their own domain*. Deliberate (shared addresses) but worth flagging as policy: full-address alignment would need an extra flag.
5. **README / traceability mismatches:** README claims **IMAP** support ("IMAP/POP/authenticated SMTP submission", README.md:5) — no IMAP code exists; claims acceptance criterion **SYS-MBX-007** — which the matrix ties to mailbox signatures/settings, not protocols; while the code annotates **SYS-PROTO-001/002/003** (submission.ts:3, pop3.ts:6, store.ts:7) — an id family absent from `docs/traceability/matrix.yaml` entirely. SYS-PROTO-003 (presumably IMAP) has no implementation anywhere. The README's hexagonal boilerplate is also inaccurate in the small (the ports live in `src/ports/outbound/store.ts`, and the "e.g. `Storage`, `Index`, `SenderPort`" list is template text).
6. **`InMemoryAuthenticator` is a plain-text credential map** (in-memory.ts:20–23). Fine as a labeled fake (ADR-0003), but it must never be promoted; a real adapter must delegate to the identity credential store's hashed verification.
7. **Not wired into the product** (§6): no socket server, no port exposed, no adapter over real stores. Everything here is spec-model + tests; treat any "we support POP3" claim as false until the integration work in §6's last paragraph is done.
8. Minor: `USER` accepts any name and `PASS` failure leaves the session in AUTHORIZATION for unlimited retries — no lockout/back-off exists at this layer (a transport adapter would need to add rate-limiting); `LIST n` (single-message form) is unsupported and falls through to the multi-line listing of everything.
