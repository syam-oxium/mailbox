# mta — Deep Dive

> Outbound Mail Transfer Agent model: queueing, DKIM signing at enqueue, per-recipient delivery attempts with exponential-ish backoff, permanent bounces with RFC-3464-style DSNs, and the attachment size policy. Implements **CAP-MTA** (§4.12), acceptance criteria **SYS-MTA-001…004** in code (005–007 are satisfied elsewhere — migration relay, deliverability config, runbooks; see `docs/traceability/matrix.yaml:555–595`) plus **SYS-NFR-003** (attachment limits). Package: `@email-platform/mta`, at `services/mta/`.

**Wiring status up front:** this service is a *reference model with in-memory adapters only*. Nothing outside `services/mta/` imports `@email-platform/mta` (grep-verified across `apps/`, `services/`, `packages/`). The **real** outbound path of the running product is `SmtpRelayOutbound` in the mailbox package handing mail to Postfix (see §6); the real inbound path is the inbound-security daemon. `MtaService` exists to model queue/retry/DSN semantics per the spec, exercised only by its unit tests.

---

## 1. Source map

All paths relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/mta/`.

### `src/domain/outbound-message.ts` (37 lines) — the queued message

| Lines | Item | Account |
| --- | --- | --- |
| 1 | `RecipientState` | `'pending' \| 'delivered' \| 'deferred' \| 'bounced'`. |
| 3–10 | `RecipientStatus` | Per-recipient delivery ledger: `address`, `state`, `attempts`, `lastCode?`, `lastDetail?`, `nextAttemptAt?` (ISO). |
| 12 | `MessageState` | `'queued' \| 'in_progress' \| 'completed'`. |
| 14–25 | `OutboundMessage` | `id`, `from`, `headers: Record<string,string>`, `body`, `dkimSignature?` (applied at enqueue time, comment 20), `recipients[]`, `state`, `createdAt`, `scheduledAt` (both ISO). |
| 27–29 | `isComplete` | Every recipient is `delivered` or `bounced`. |
| 31–37 | `pendingRecipients` | Recipients in `pending`/`deferred` whose `nextAttemptAt` is absent or ≤ now — the per-recipient backoff gate. |

### `src/domain/retry.ts` (12 lines) — backoff schedule

| Lines | Item | Account |
| --- | --- | --- |
| 5 | `BACKOFF_SECONDS = [0, 300, 900, 3600, 14400, 43200]` | 0 s, 5 m, 15 m, 1 h, 4 h, 12 h (SYS-MTA-003). |
| 7 | `MAX_ATTEMPTS = 6` | = schedule length. |
| 9–12 | `nextAttemptDelaySeconds(attempt)` | Indexes the schedule by the attempt count; `null` once `attempt >= MAX_ATTEMPTS` (bounce). Note the service calls this with the *post-increment* attempts, so after the 1st failed attempt the delay is `BACKOFF_SECONDS[1] = 300 s`, and after the 6th it returns `null`. |

### `src/domain/dsn.ts` (36 lines) — Delivery Status Notification

| Lines | Item | Account |
| --- | --- | --- |
| 7–10 | `Dsn` | `{headers, body}` — a simple pair the MTA can re-inject as inbound (comment 3–6, SYS-MTA-004). |
| 12–36 | `buildDsn(msg, postmaster)` | `null` when no recipient is `bounced` (13–14). Body: fixed intro lines + one `<addr>: <code> <detail>` per bounced recipient (defaults `550` / `'failed'`, 21) + `Original-Subject:` pulled from `Subject`/`subject` headers with `'(no subject)'` fallback (16, 23). Headers: `From: postmaster`, `To: msg.from`, `Subject: 'Undelivered Mail Returned to Sender'`, `Auto-Submitted: auto-replied` (loop suppression), `text/plain; charset=utf-8` (27–33). Lines joined with CRLF (34). It is "RFC 3464-ish": human-readable only — no `multipart/report`, no `message/delivery-status` part, no `Original-Envelope-Id`. |

### `src/domain/attachment-policy.ts` (51 lines) — size policy (SYS-NFR-003)

| Lines | Item | Account |
| --- | --- | --- |
| 7–11 | Constants | `MB`, `SEND_LIMIT_BYTES = 25 MB`, `RECEIVE_LIMIT_BYTES = 50 MB`, `ENCODING_OVERHEAD = 1.33` (~base64 inflation). |
| 13–21 | `Attachment` / `AttachmentAction` | Action union: `inline` \| `convert-to-link` (with reason) \| `reject` (with reason). |
| 24–26 | `encodedSize` | `ceil(bytes * 1.33)` — the wire size after transfer encoding. |
| 32–46 | `planOutboundAttachments` | Per attachment: `bytes <= 0` → `reject` ('Empty attachment.'); encoded size over the 25 MB send limit → `convert-to-link` (auto-conversion to a storage link instead of a hard bounce, reason text at 41); else `inline`. |
| 49–51 | `acceptsInbound(totalBytesEncoded)` | Inbound gate: encoded total ≤ 50 MB. |

Note the mailbox/webmail layers implement their own compatible caps (`MAX_ATTACHMENTS_TOTAL_BYTES` in mailbox-service.ts:62; the `ceil(raw/3)*4` encoded-size check in `apps/webmail/lib/mail-actions.ts:17–19`; the 30 MiB inbound cap in `apps/webmail/app/api/inbound/route.ts:7`) — they mirror this policy but do **not** import it.

### `src/application/mta-service.ts` (140 lines) — the queue processor

| Lines | Item | Account |
| --- | --- | --- |
| 14–20 | `EnqueueRequest` | `from`, `to[]`, `headers`, `body`, `scheduledAt?`. |
| 22–28 | `DeliveryReport` | Per-recipient outcome of one `processDue` pass: `messageId`, `recipient`, `outcome`, `code?`, `detail?`. |
| 30–39 | `MtaDeps` | `queue`, `transport`, `clock`, `ids`, `signer`, `postmaster`, optional `onDsn` callback (bounced-recipient DSNs are handed back here for re-injection as inbound, comment 37). |
| 45–72 | `enqueue` | Validates `from` and every recipient with `EmailAddress.parse` (throws the `ValidationError` on failure, 46–51 — rejects >254 chars, CR/LF injection, malformed local/domain parts per `packages/domain-core/src/email-address.ts:16–35`). Signs with `signer.sign(fromDomain, headers, body)` (54). Builds the `OutboundMessage`: minted id, all recipients `pending`/0 attempts, `state: 'queued'`, `scheduledAt = req.scheduledAt ?? now` (55–69). Saves and returns it. |
| 75–139 | `processDue` | The delivery loop, per due message: <br>1. `queue.due(nowMs)` (77). <br>2. `pendingRecipients(msg, nowMs)` — skip the message entirely when none are actionable (81–82). <br>3. Mark `in_progress` (83), send ONE envelope to all target recipients via `transport.send` (85–91), get per-recipient outcomes back. <br>4. Per target recipient (93–127): `attempts += 1`; **if the transport returned no outcome for that address, OR outcome `delivered` → state `delivered`** (96–97 — the missing-outcome-as-success risk, §8.1); `bounced` → record code/detail (98–101); `deferred` → `nextAttemptDelaySeconds(attempts)`: `null` → bounce with `550 'too many attempts'` defaults (104–107), else `deferred` + `nextAttemptAt = now + delay` (109–112). Push a `DeliveryReport` (115–126). <br>5. If `isComplete`: `state = 'completed'`, build the DSN and invoke `onDsn` when any recipient bounced (129–132); else back to `queued` (134). Save (136). |

### `src/ports/outbound/ports.ts` (41 lines) — port interfaces

Tabled in §4. `Clock` 3–5, `IdGenerator` 7–9 (no prefix arg, unlike mailbox's), `SendEnvelope` 11–17, `RecipientOutcome` 19–24, `TransportPort` 27–29 ("Loopback in dev; SMTP client or relay API in production", 26), `QueueStore` 31–36, `DkimSigner` 39–41.

### `src/adapters/outbound/in-memory.ts` (87 lines) — the only adapters

| Lines | Item | Account |
| --- | --- | --- |
| 18–35 | `InMemoryQueue` | Map by id; `save`/`get`/`all` deep-clone via `structuredClone` (so the service's in-place mutations of a fetched message don't leak into the store until `save`). `due(nowMs)` = every non-`completed` message with `scheduledAt <= now` (28–31) — note it does NOT consult per-recipient `nextAttemptAt`; that gate is `pendingRecipients` in the service. |
| 37 | `LoopbackRule` | `(address) => outcome` — deterministic per-address behavior for tests. |
| 40–59 | `LoopbackTransport` | ADR-0003 deterministic stand-in for SMTP: records every envelope in `delivered[]`, answers each recipient per the rule with canonical codes `250 OK` / `451 try later` / `550 no such user` (48–57). |
| 61–72 | `CryptoDkimSigner` | Generates (or accepts) a 2048-bit RSA `DkimKeyPair` from `@email-platform/crypto`; `sign` builds `v=1; a=rsa-sha256; c=relaxed/relaxed; d=<domain>; s=<selector>; bh=<bodyHash>` then signs **`` `${tags};${JSON.stringify(headers)}` ``** (69) — i.e. the header canonicalization is literally `JSON.stringify`, not RFC 6376 relaxed canonicalization (§8.2). `bodyHash` is sha256-base64 of the body (`packages/crypto/src/dkim.ts:47–49`); `signMessage` is RSA-SHA256 over the concatenated string (52–57). Verifiable only by this platform's own `verifyMessage`, never by a real receiver. |
| 74–87 | `SystemClock` / `SequentialIds` | Wall clock; `msg-N` counter (restart-resetting — fine here because the queue itself is in-memory). |

### `src/index.ts` (44 lines) — public surface + factory

Re-exports domain, service, port types, adapters (1–22). `createMta(overrides)` (33–44): defaults `InMemoryQueue` + `LoopbackTransport` + `SystemClock` + `SequentialIds` + fresh `CryptoDkimSigner` + `postmaster@localhost`; `onDsn` spread in only when provided.

### Tests

`tests/unit/mta-service.test.ts` (64), `tests/unit/attachment-policy.test.ts` (42) — see §7.

### Other files

`README.md` — CAP-MTA §4.12, SYS-MTA-001…007, hexagonal boilerplate. Note it advertises "SMTP submission/relay, queueing, retries, TLS" — submission validation actually lives in `protocol-access`, and no TLS/SMTP client code exists in this package (§8.5). `package.json`/`tsconfig.json`/`vitest.config.ts` — standard.

---

## 2. Domain model

### OutboundMessage (`domain/outbound-message.ts:14–25`)

| Field | Type | Invariant / meaning |
| --- | --- | --- |
| `id` | `string` | Minted at enqueue (`msg-N` with the default ids). |
| `from` | `string` | Validated by `EmailAddress.parse` at enqueue. |
| `headers` | `Record<string,string>` | Opaque to the MTA except `Subject` (DSN) — passed through to transport verbatim. |
| `body` | `string` | Verbatim payload. |
| `dkimSignature?` | `string` | The DKIM-Signature header value computed at enqueue with the From-domain (mta-service.ts:54); travels on every send attempt (90). |
| `recipients[]` | `RecipientStatus[]` | Per-recipient state machine: `pending → delivered` \| `pending/deferred → deferred (backoff) → bounced`. `attempts` counts send attempts; `nextAttemptAt` gates retries. |
| `state` | `MessageState` | `queued → in_progress (transient, within one processDue pass) → queued \| completed`. `in_progress` is never observable at rest — the message is saved only after the pass resolves it back (mta-service.ts:129–136). |
| `createdAt` / `scheduledAt` | ISO | `scheduledAt` gates first eligibility in `due()`; it is **never advanced** on deferral — per-recipient `nextAttemptAt` is the retry gate (§8.4). |

### RecipientStatus state machine

| From | Event | To | Where |
| --- | --- | --- | --- |
| `pending`/`deferred` (due) | transport says `delivered` **or returns no outcome** | `delivered` | mta-service.ts:96–97 |
| `pending`/`deferred` (due) | transport says `bounced` | `bounced` (+code/detail) | 98–101 |
| `pending`/`deferred` (due) | transport says `deferred`, attempts < 6 | `deferred` (+`nextAttemptAt = now + BACKOFF[attempts]`) | 109–112 |
| `pending`/`deferred` (due) | transport says `deferred`, attempts ≥ 6 | `bounced` (`550 too many attempts` defaults) | 103–107 |

### Dsn (`domain/dsn.ts:7–10`) and attachment policy value objects

As tabled in §1. `AttachmentAction` is a discriminated union on `kind`; `convert-to-link` is the deliberate alternative to bouncing oversized mail (comment 1–5).

---

## 3. Application logic — `MtaService`

### `enqueue(req)` — mta-service.ts:45–72 (SYS-MTA-001/002)
1. Parse-validate `from`; throw its `ValidationError` on failure (46–47). Parse-validate every recipient the same way (48–51). Rejection therefore happens **before** anything is queued — invalid addresses never enter the queue.
2. `dkim = signer.sign(fromDomain, headers, body)` (54) — signing is an enqueue-time, one-shot act; the signature is stored on the message and replayed on every attempt.
3. Build the message (55–69): all recipients start `{state:'pending', attempts:0}`; `state:'queued'`; `scheduledAt = req.scheduledAt ?? now` (scheduled-send support).
4. `queue.save(msg)`; return the message.

Edge cases: empty `to[]` is accepted (no recipients → `pendingRecipients` is always empty → `processDue` skips it forever; it also never completes — a zombie entry). Headers are not sanitized here (EmailAddress rejects CR/LF in addresses, but header *values* are caller-trusted).

### `processDue()` — mta-service.ts:75–139 (SYS-MTA-001/003/004)
Documented step-by-step in §1. Additional semantics worth pinning down:

- **One envelope per message per pass:** all currently-due recipients of a message ride a single `transport.send` (85–91); mixed outcomes then fan out per recipient. Recipients still inside their backoff window are excluded from `to` and untouched.
- **Outcome matching is by address string equality** (`outcomes.find(o => o.address === rcpt.address)`, 94) — no normalization, so a transport that echoes a case-changed or rewritten address is treated as *missing* → **delivered** (§8.1).
- **Retry accounting:** `attempts` is incremented before consulting the schedule (95, 103), so a recipient deferred on its 6th attempt bounces (`nextAttemptDelaySeconds(6) === null`). The unit test walks exactly this ladder (mta-service.test.ts:37–63).
- **DSN emission:** exactly once, at the pass where the message first becomes complete, covering **all** bounced recipients of the message in one notification (129–132). If `onDsn` is not provided the DSN is silently discarded. If `onDsn` throws, the message is left `completed`-assigned in memory but **unsaved** (the throw propagates before `queue.save` at 136) — the next pass would retry the whole message-completion, a benign but real re-entry quirk.
- **Return value:** the flat `DeliveryReport[]` across all messages processed in the pass, in recipient order.

---

## 4. Ports & adapters

### Ports (`src/ports/outbound/ports.ts`)

| Port | Lines | Methods | Purpose |
| --- | --- | --- | --- |
| `Clock` | 3–5 | `now(): Date` | Injectable time. |
| `IdGenerator` | 7–9 | `next(): string` | Message ids (no prefix parameter). |
| `TransportPort` | 27–29 | `send(SendEnvelope): Promise<RecipientOutcome[]>` | The next hop. Envelope (11–17): `from`, `to[]`, `headers`, `body`, `dkimSignature?`. Outcome (19–24): `address`, `outcome`, `code?`, `detail?`. |
| `QueueStore` | 31–36 | `save`, `get`, `due(nowMs)`, `all` | Message persistence. No delete — completed messages remain forever. |
| `DkimSigner` | 39–41 | `sign(domain, headers, body): string` | Returns the DKIM-Signature header value. |

### Adapters — **in-memory only**

| Adapter | Lines (in-memory.ts) | Implements | Notes |
| --- | --- | --- | --- |
| `InMemoryQueue` | 18–35 | `QueueStore` | structuredClone isolation; `due` = non-completed ∧ `scheduledAt <= now`. |
| `LoopbackTransport` | 40–59 | `TransportPort` | Deterministic per-address rule; records envelopes; canonical 250/451/550 codes. The ADR-0003 dev stand-in. |
| `CryptoDkimSigner` | 61–72 | `DkimSigner` | Real RSA-SHA256 over a **non-canonical** string (see §8.2). Default: a freshly generated 2048-bit keypair per instance — signatures are never verifiable against any published DNS record. |
| `SystemClock` / `SequentialIds` | 74–87 | `Clock` / `IdGenerator` | Wall clock; `msg-N`. |

There is **no file-backed queue, no SMTP-client transport, no external-relay adapter** in this package. Production outbound transport lives in `services/mailbox/src/adapters/outbound/smtp-relay.ts` (`SmtpRelayOutbound` → nodemailer → Postfix), which supersedes this service's role in the deployed system.

---

## 5. Persistence ("DB") schema

**This platform has no database — and this service additionally has no durable adapter at all.** The only `QueueStore` implementation is `InMemoryQueue` (`src/adapters/outbound/in-memory.ts:18–35`): a `Map<string, OutboundMessage>` cloned on every read/write, alive only for the process lifetime. There is no store file path, no env var, no atomic-write machinery, and nothing for a restart to recover — an enqueue lost to a crash is simply gone. If this service were ever promoted to production duty, it would need a file/queue adapter with the same temp+rename/0600/serialized-write discipline used by `FileMailboxRepo` (see `docs/deep-dive/mailbox.md` §5) plus crash-safe attempt accounting.

For reference, the record shape that *would* be persisted is exactly `OutboundMessage` (§2), e.g.:

```json
{
  "id": "msg-1",
  "from": "alice@acme.com",
  "headers": { "From": "alice@acme.com", "To": "bob@beta.com", "Subject": "Hi" },
  "body": "hello",
  "dkimSignature": "v=1; a=rsa-sha256; c=relaxed/relaxed; d=acme.com; s=default; bh=…; b=…",
  "recipients": [
    { "address": "bob@beta.com", "state": "deferred", "attempts": 2,
      "lastCode": 451, "lastDetail": "try later", "nextAttemptAt": "2026-08-04T10:15:00.000Z" }
  ],
  "state": "queued",
  "createdAt": "2026-08-04T10:00:00.000Z",
  "scheduledAt": "2026-08-04T10:00:00.000Z"
}
```

Production vs tests: there is no production composition; tests (and any future caller) build via `createMta()` with in-memory everything (`src/index.ts:33–44`).

---

## 6. UI flow — where this service is (NOT) wired

**`@email-platform/mta` has zero importers outside its own package** (grep across `apps/`, `services/`, `packages/`, `tests/` finds only `services/mta/**` and the traceability matrix). Concretely:

- **Real outbound path:** webmail server actions → `MailboxService.sendComposed`/`reply` → `OutboundPort` = `SmtpRelayOutbound` built by `createOutbound(process.env, { dkimResolver })` at the webmail composition root (`apps/webmail/lib/platform.ts:477`), pointed at the compose-file Postfix (`SMTP_HOST: postfix`, `deploy/compose/docker-compose.prod.yml:25`). Queueing/retry there is delegated to Postfix itself; DKIM is real per-domain signing via nodemailer (`services/mailbox/src/adapters/outbound/smtp-relay.ts:91–151`) with keys from the identity-directory domains store — **not** `CryptoDkimSigner`.
- **Real inbound path:** `services/inbound-security/src/daemon.ts` (SMTP ingest on :25) → POST `/api/inbound` on webmail → `MailboxService.receive`. No MTA queue is involved.
- **Retry/DSN semantics in production** therefore come from Postfix, not from `retry.ts`/`dsn.ts`. The `BACKOFF_SECONDS` schedule and `buildDsn` shape are the *specified* behavior (SYS-MTA-003/004) that the model encodes and the tests verify.
- **Attachment policy:** the 25/50 MB + 1.33 overhead numbers are re-implemented (not imported) at the enforcement points — webmail composer cap (`apps/webmail/lib/mail-actions.ts:17–19,45`), mailbox service fail-safe (`services/mailbox/src/application/mailbox-service.ts:62`), inbound route cap (`apps/webmail/app/api/inbound/route.ts:7`).

There is no route, server component, client component, or server action anywhere that reaches `MtaService`.

---

## 7. Tests & enforced invariants

| Test file | Invariants locked in |
| --- | --- |
| `tests/unit/mta-service.test.ts` (64) | **Sign + deliver (SYS-MTA-001/002)** (9–27): an enqueued message carries a `v=1; a=rsa-sha256` DKIM signature; a loopback pass reports `delivered` for the recipient; the *same* signature value rides the transport envelope (26). **Invalid sender rejected** (29–34): `enqueue` throws on a malformed From before anything is queued. **Retry → bounce → DSN (SYS-MTA-003/004)** (37–63): with an always-`deferred` transport, driving `processDue` through `MAX_ATTEMPTS + 1` passes (advancing a FakeClock far past every backoff window each time) ends in `bounced`, and exactly one DSN is emitted whose body names the failed recipient and whose `To` is the original sender. |
| `tests/unit/attachment-policy.test.ts` (42) | Encoding overhead math (`encodedSize(MB) = ceil(MB*1.33)`, 12–14); small attachments stay `inline` (16–19); a 20 MB raw file (≈26.6 MB encoded) is **converted to a link, not bounced** (21–26); empty attachments are rejected (28–31); the inbound gate is exactly ≤50 MB encoded (33–36); the exported limits are the documented 25/50 MB (38–41). |

What the tests do **not** cover (and therefore do not protect): the missing-outcome-treated-as-delivered branch, mixed-recipient outcomes in a single message, DSN-callback failure re-entry, address-mismatch between envelope and outcome, and any durability property (there is nothing durable).

---

## 8. Risks, gaps, TODOs

1. **Missing transport outcome is treated as DELIVERED** (`mta-service.ts:96–97`: `if (!outcome || outcome.outcome === 'delivered') rcpt.state = 'delivered'`). A transport that drops a recipient from its response — or echoes a normalized/rewritten address that fails the strict string match at 94 — silently marks that recipient delivered. Fail-open on the most important signal in an MTA; the safe default is deferred (or bounced with a distinct diagnostic).
2. **DKIM signing is not RFC 6376 canonicalization:** `CryptoDkimSigner.sign` signs `` `${tags};${JSON.stringify(headers)}` `` (`in-memory.ts:69`) rather than relaxed-canonicalized `h=` headers, and the `tags` string omits `h=` entirely. The signature also defaults to a **freshly generated keypair per instance** (63), so nothing external can ever verify it. Acknowledged as a dev simplification (`packages/crypto/src/dkim.ts:9–13`: "an external-grade signer is an outbound-adapter concern") — the real signer is nodemailer's in `SmtpRelayOutbound`. Do not promote this signer beyond tests.
3. **No durable queue:** `InMemoryQueue` only. Crash = queued mail loss; restart = attempt-history loss. Also `QueueStore` has no delete/compaction, so completed messages accumulate unboundedly for the process lifetime.
4. **`due()` scans every incomplete message every pass** (`in-memory.ts:28–31`): deferral never advances `scheduledAt`, so a message with one far-future retry is re-fetched (and skipped via `pendingRecipients`) on every tick — O(queue) busy work, fine in-memory, pathological for any future durable adapter that copies this contract.
5. **README overstates the surface:** claims "SMTP submission/relay … TLS" (`README.md:5`) — submission validation lives in `protocol-access`, and there is no TLS or socket code here at all. Acceptance range "SYS-MTA-001…007" is only 001–004 in this package (005 = migration, 006 = deliverability config, 007 = runbooks per the matrix).
6. **DSN is not a compliant RFC 3464 report** (no `multipart/report`, no machine-readable `message/delivery-status` part) and is discarded when `onDsn` is absent (`mta-service.ts:132`). An `onDsn` throw aborts the pass **before** `queue.save`, leaving that message's just-mutated clone unsaved — harmless with the cloning in-memory store, but a re-delivery/duplicate-DSN hazard for a durable adapter.
7. **Zero-recipient messages are permanent zombies:** enqueue accepts `to: []`; such a message is never complete and never actionable.
8. **`enqueue` trusts header values** — only addresses are CR/LF-screened (via `EmailAddress.parse`); `headers` go to the transport verbatim.
9. **Not wired into the product** (§6): any behavior change here alters spec conformance tests only, not deployed mail flow. Conversely, real-world retry/DSN behavior (Postfix's) is not covered by these tests — a genuine traceability gap between SYS-MTA-003/004 evidence and the running system.
