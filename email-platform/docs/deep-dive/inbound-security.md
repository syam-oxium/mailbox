# inbound-security — Deep Dive

> The MX-facing inbound mail defence: a deterministic four-stage filter pipeline (authentication, spam, attachment sandbox, content compliance) with quarantine review, disposition logging, journaling hand-off, an anti-BEC engine, scanning SLAs, and a real SMTP ingest daemon that feeds webmail. Implements **CAP-INB** (spec §4.10), acceptance criteria **SYS-INB-001…009**, plus **SYS-NFR-015** (sandbox latency budget) and **SYS-NFR-017** (threat-block efficacy). Architecture constraints: **SYS-ARCH-002** (contracts-only cross-service, no shared DB), **SYS-ARCH-003 / SYS-ENG-001** (hexagonal ports & adapters, dependency direction enforced by dependency-cruiser).

All paths below are relative to `services/inbound-security/` unless absolute.

---

## 1. Source map

Ten source files + five test files. Domain is pure (no I/O); the application service orchestrates over outbound ports; two adapters exist — the in-memory outbound fakes and a **real** inbound SMTP adapter; `daemon.ts` is the deployed composition root.

### 1.1 `src/domain/disposition.ts` (23 lines)

The shared verdict vocabulary for every filter stage.

| Lines | Content |
| --- | --- |
| 1–6 | Header: disposition vocabulary shared across stages (SYS-INB-001/004/006), "ordered by increasing severity so a pipeline can always escalate". |
| 7 | `type Disposition = 'deliver' \| 'banner' \| 'spam' \| 'quarantine' \| 'reject'`. |
| 9–15 | `SEVERITY: Record<Disposition, number>` — deliver 0, banner 1, spam 2, quarantine 3, reject 4. |
| 17–19 | `escalate(a, b)` — returns the more severe of the two (ties keep `a`). This is the pipeline's fold operator. |
| 21–23 | `isMoreSevere(a, b)` — strict comparison helper (exported, currently unused inside the service). |

### 1.2 `src/domain/pipeline.ts` (146 lines)

The four-stage filter pipeline (SYS-INB-001/002/003/007), fully deterministic and side-effect free.

| Lines | Content |
| --- | --- |
| 1–8 | Header: "deterministic, ordered set of stages each contributing a disposition and a reason"; result is the most severe disposition, with a per-stage trace retained for logging/searchability (SYS-INB-006). Imports `escalate`/`Disposition`. |
| 10–15 | `AuthResults` — `spf: 'pass'\|'fail'\|'softfail'\|'none'`, `dkim: 'pass'\|'fail'\|'none'`, `dmarc: 'pass'\|'fail'\|'none'`, `arc: 'pass'\|'fail'\|'none'`. |
| 17–25 | `InboundMessage` — `id`, `from`, `to[]`, `subject`, `body`, `auth`, and `attachments: { filename; sha256; sizeBytes }[]` (metadata only — **no bytes** in the domain message; bytes ride the deliver envelope, see §1.9). |
| 27–32 | `ContentComplianceRule` — `id`, case-insensitive `phrase` matched against subject+body, and a `disposition` to apply. |
| 34–45 | `PipelineConfig` — `spamThreshold` (SYS-INB-002, "allowlists deliberately minimized"), `sandboxEnabled` (SYS-INB-003), `maliciousHashes[]`, `dangerousExtensions[]`, `contentRules[]` (SYS-INB-007). |
| 47–53 | `DEFAULT_PIPELINE_CONFIG` — threshold **5**, sandbox **on**, no malicious hashes, dangerous extensions `['exe','scr','js','vbs','bat','cmd','jar']`, no content rules. |
| 55–65 | `StageOutcome { stage, disposition, reason }` and `PipelineResult { disposition, spamScore, stages }`. |
| 67 | `SPAM_TERMS = ['viagra','lottery','wire transfer','bitcoin','prince','act now']`. |
| 69–72 | `ext(filename)` — lowercased extension after the last dot, `''` when none. |
| 74–87 | **Stage 1** `authStage` (SYS-INB-001): `dmarc === 'fail'` → `quarantine`/`dmarc-fail` (:77–79); `spf === 'fail' && dkim !== 'pass'` → `spam`/`spf-fail-no-dkim` (:80–82); `dmarc === 'none' \|\| spf === 'none'` → `banner`/`unauthenticated-sender` (:83–85); else `deliver`/`authenticated` (:86). |
| 89–98 | **Stage 2** `spamStage` (SYS-INB-002): haystack = lowercased `subject + ' ' + body` (:91); +3 per `SPAM_TERMS` hit (:93); +4 for a raw-IP URL `/https?:\/\/\d+\.\d+\.\d+\.\d+/` (:94); +2 when `dkim === 'fail'` (:95); `spam` iff `score >= cfg.spamThreshold` (:96); reason is the string `score=${score}` (:97) — see §8 for the round-trip hazard. |
| 100–118 | **Stage 3** `sandboxStage` (SYS-INB-003): disabled → `deliver`/`sandbox-disabled` (:102–104); per attachment, sha256 in `maliciousHashes` → **`reject`**/`malware:<filename>` (:106–108); extension in `dangerousExtensions` → **`quarantine`**/`dangerous-ext:<filename>` (:109–115); else `deliver`/`clean` (:117). |
| 120–133 | **Stage 4** `contentStage` (SYS-INB-007): first matching `contentRules` phrase (case-insensitive substring against subject+body) wins with `rule:<id>` (:123–130); else `deliver`/`no-match` (:132). |
| 135–146 | `runPipeline` — runs all four stages in order (:136–141), folds to the maximum severity via `escalate` starting from `deliver` (:142–143), then **recovers `spamScore` by string-parsing the spam stage's reason**: `Number(stages[1]?.reason.split('=')[1] ?? 0)` (:144). Returns `{ disposition, spamScore, stages }` (:145). |

Key property: stages don't short-circuit — all four always run, so the `stages` trace is complete even for a `reject`, and a later stage cannot *lower* the verdict (the fold is monotone non-decreasing in severity).

### 1.3 `src/domain/quarantine.ts` (61 lines)

Release/deny review workflow with named reviewers (SYS-INB-004).

| Lines | Content |
| --- | --- |
| 1–5 | Header + imports of `ValidationError`, `PermissionDeniedError` from `@email-platform/domain-core`. |
| 7 | `QuarantineState = 'pending_review' \| 'released' \| 'denied'`. |
| 9–18 | `QuarantineEntry` — `id`, `messageId`, `reason`, `state`, `quarantinedAt`, optional `reviewedBy`/`reviewedAt`/`reviewNote`. |
| 20–23 | `ReviewerRoster { reviewers: string[] }` — user IDs permitted to release/deny. |
| 25–33 | `canReview` (roster membership) and `assertReviewer` — throws **`PermissionDeniedError`** for anyone not on the roster (:29–33). |
| 35–47 | `release(entry, roster, reviewer, at, note?)` — asserts reviewer (:42), throws `ValidationError` unless `state === 'pending_review'` (:43–45), returns a **new** entry `{ ...entry, state: 'released', reviewedBy, reviewedAt, reviewNote }` (:46). |
| 49–61 | `deny(...)` — identical shape, terminal state `'denied'` (:56–60). |

Both transitions are immutable (spread, never mutate) and one-shot: there is no path out of `released` or `denied`.

### 1.4 `src/domain/bec.ts` (96 lines)

Built-in anti-BEC engine (SYS-INB-008) — additive scoring plus the recorded build-vs-buy decision.

| Lines | Content |
| --- | --- |
| 1–7 | Header: "we rely on our built-in engine rather than a specialist third-party processor; this module *is* that engine plus the recorded decision/rationale." |
| 9–18 | `BecSignals` — `fromDisplayName`, `fromDomain`, `replyToDomain?`, `subject`, `body`, `knownExecutives[]`, `ownDomain`. |
| 20–24 | `BecVerdict { score: number /* 0–1 */, risk: 'low'\|'medium'\|'high', reasons: string[] }`. |
| 26–38 | Hand-rolled two-row `levenshtein(a, b)` (dynamic programming, O(len a × len b)). |
| 40–47 | `isLookalikeDomain(domain, ownDomain)` — case-insensitive; `false` when equal; true when edit distance is 1 or 2 (:45–46). |
| 49–50 | `URGENT_FINANCIAL` regex: `wire transfer\|urgent payment\|update bank\|gift card\|invoice attached\|change.*account\|pay immediately` (case-insensitive, word-bounded). |
| 52–86 | `evaluateBec` — four additive signals: exec display-name match (case-insensitive exact after trim) **and** external sender domain → **+0.5** (:56–63); look-alike domain → **+0.3** (:65–68); `replyToDomain` present and ≠ `fromDomain` → **+0.2** (:70–76); urgent-financial language in subject or body → **+0.3** (:78–81). Score capped at 1 (:83); risk = `high` at ≥0.7, `medium` at ≥0.4, else `low` (:84). |
| 88–96 | `BEC_ENGINE_DECISION` — the SYS-INB-008 decision record: `engine: 'built-in'`, `specialistProcessor: null`, rationale (privacy: no message content shared with a third party; "revisit if false-negative rate exceeds target"). |

**Not invoked by `runPipeline` or `InboundSecurityService.process()`** — the engine is complete and tested but the integration seam is open (§8).

### 1.5 `src/domain/sla.ts` (65 lines)

Scanning SLAs: sandbox latency budget + staged OU rollout (SYS-NFR-015), threat-block efficacy bar (SYS-NFR-017).

| Lines | Content |
| --- | --- |
| 10–15 | `SandboxBudget { maxAddedLatencyMs }`; `DEFAULT_SANDBOX_BUDGET = 5 * 60 * 1000` (~5 min). |
| 17–24 | `RolloutStage { ou, enabled }`; `withinLatencyBudget(observedMs, budget)` — inclusive `<=` comparison (:23). |
| 26–29 | `sandboxEnabledForOu(stages, ou)` — per-OU lookup, **defaults to `false` for unknown OUs** (:28). |
| 35–49 | `ThreatSample { totalMalicious, blockedMalicious, totalLegitimate, blockedLegitimate }`; `EfficacyResult`; constants `EFFICACY_BAR = 0.999`, `MAX_FALSE_POSITIVE_RATE = 0.001`. |
| 51–65 | `evaluateEfficacy` — blockRate (1 when zero malicious), falsePositiveRate (0 when zero legitimate); `meetsBar` requires **both** `blockRate >= 0.999` **and** `falsePositiveRate <= 0.001` (:63) — "augmentation must never trade away legitimate mail". |

Like BEC, this module is exported and tested but **not called from `process()`** (§8).

### 1.6 `src/application/inbound-service.ts` (126 lines)

The use-case orchestrator.

| Lines | Content |
| --- | --- |
| 1–18 | Imports: domain-core errors, pipeline, quarantine transitions, port types. |
| 20–30 | `InboundDeps` — `store`, `clock`, `ids`, `journal`, `audit`, `config`, `roster`, and `retainInbound: boolean` (SYS-INB-005: "retain inbound (incl. spam/quarantine) via journaling"). |
| 32–36 | `ProcessResult { disposition, pipeline, quarantineId? }`. |
| 38–79 | `InboundSecurityService.process(msg)` — see §3.1 for the walkthrough: run pipeline (:43), collect non-`deliver` stage reasons as `stage:reason` strings (:45–47), append a `DispositionLogEntry` (:49–59), journal when `retainInbound` (:61–63), create a `pending_review` `QuarantineEntry` when the verdict is `quarantine` (:65–76). |
| 81–83 | `listQuarantine()` — pass-through to the store. |
| 85–97 | `releaseQuarantine` / `denyQuarantine` — load entry via `requireEntry`, run the domain transition with the roster + clock, persist the new entry, return it. |
| 99–105 | `searchDispositions(query)` (SYS-INB-006) — pass-through to `store.searchLog`. |
| 107–117 | `viewForInvestigation(userId, messageId, justification)` (SYS-INB-009) — throws `ValidationError` on blank justification (:113–115), else records the access via the audit port with a timestamp (:116). |
| 119–123 | `requireEntry` — `NotFoundError` when the quarantine id is unknown. |
| 126 | Re-exports `DEFAULT_PIPELINE_CONFIG`. |

### 1.7 `src/ports/outbound/ports.ts` (41 lines)

| Lines | Content |
| --- | --- |
| 4–10 | `Clock { now(): Date }`, `IdGenerator { next(prefix): string }`. |
| 12–22 | `DispositionLogEntry` — `id`, `messageId`, `from`, `to[]`, `subject`, `disposition`, `reasons[]`, `at` ("a searchable record of every inbound disposition", SYS-INB-006). |
| 24–31 | `InboundStore` — `appendLog`, `searchLog({ text?, disposition? })`, `putQuarantine`, `getQuarantine`, `listQuarantine`. |
| 33–36 | `JournalPort { journal(messageId, disposition) }` — SYS-INB-005 hand-off to archival. |
| 38–41 | `AuditPort { recordAccess(userId, messageId, justification, at) }` — SYS-INB-009. |

### 1.8 `src/adapters/outbound/in-memory.ts` (80 lines)

| Lines | Content |
| --- | --- |
| 12–16 | `SystemClock` — `new Date()`. |
| 18–25 | `SequentialIds` — per-prefix counter map producing `prefix-1`, `prefix-2`, … (resets on restart; see §8). |
| 27–61 | `InMemoryInboundStore` — `log: DispositionLogEntry[]` (:28) + `quarantine: Map<string, QuarantineEntry>` (:29). `searchLog` filters by exact disposition and case-insensitive substring over `from + to + subject + messageId` (:39–48). `putQuarantine` is an upsert by id (:50–52); `listQuarantine` returns insertion order (:58–60). |
| 63–68 | `CapturingJournal` — appends `{ messageId, disposition }` to a public array (test spy + default wiring). |
| 70–80 | `CapturingAudit` — appends `{ userId, messageId, justification, at }`. |

### 1.9 `src/adapters/inbound/smtp-ingest.ts` (291 lines) — the real SMTP adapter

The one network-facing adapter in these three services. Uses `smtp-server` and `mailparser`.

| Lines | Content |
| --- | --- |
| 1–7 | Imports: `node:crypto` `createHash`, `SMTPServer`, `simpleParser`, service/domain/port types. |
| 9–18 | Header doc: public MX-facing daemon; parses MIME, runs the pipeline, and **only for deliverable dispositions** hands off to a `deliver` callback. "This adapter deliberately does NOT import the mailbox package (cross-service imports are forbidden by SYS-ARCH-002); composition happens in the app/deployment entrypoint via `deliver`." |
| 20–35 | `DeliverableAttachment` — `filename`, `contentType`, `sizeBytes`, `sha256`, **`contentBase64`** (raw bytes, base64 for JSON transport, "~1.35× the byte size"), `inline`, `contentId?`. The domain `InboundMessage` keeps metadata only (purity); the bytes ride the deliver envelope. |
| 37–47 | `DeliverableMessage` — `from`, `to[]`, `subject`, `body` (HTML when present else plain text), `messageIdHeader`, `references[]` (threading), `attachments[]`. |
| 49 | `type Deliver = (msg: DeliverableMessage) => Promise<void>`. |
| 51–60 | `AuthContext` — `remoteAddress?`, `mailFrom?`, and `rcptTo?` with the load-bearing comment: **"SMTP envelope recipients (RCPT TO). RFC 5321 makes these authoritative for delivery — the To header is display metadata, and keying delivery off it silently loses Bcc'd/Cc'd mail"** (:53–59). |
| 62–69 | `Authenticate` hook type + doc: default is conservative — `UNAUTHENTICATED = { spf:'none', dkim:'none', dmarc:'none', arc:'none' }` (:69) so the pipeline banners unauthenticated senders; "a production deployment injects a real resolver (e.g. `mailauth`)". |
| 71–72 | **`DELIVERABLE: ReadonlySet<Disposition> = new Set(['deliver', 'banner'])`** — the inbox gate. `spam`, `quarantine`, and `reject` are withheld. |
| 74–90 | `IngestDeps { inbound: Pick<InboundSecurityService,'process'>, deliver, ids, authenticate? }`; `IngestResult { disposition, delivered, from, recipients, messageId, quarantineId? }` — `recipients` documents "envelope RCPT TO when present, else the To-header addresses" (:85), `messageId` is the canonical bracket-free Message-ID (:87). |
| 92–115 | Helpers: `addresses()` flattens mailparser `AddressObject`(s) (:92–98); `bodyOf()` prefers HTML (:100–102); `dedupeAddresses()` case-insensitive, order-preserving, first-seen spelling wins (:104–115). |
| 117–138 | `stripMsgId()` removes RFC 5322 angle brackets (:117–120); `threadingReferences(parsed)` merges `References` + `In-Reply-To` (string or string[] from mailparser) into a de-duplicated, bracket-free array so the mailbox can thread replies to existing conversations instead of guessing by subject (:128–138). |
| 140–159 | `toInboundMessage(id, parsed, auth)` — pure MIME → pipeline-message mapping; attachments hashed with **sha256 over the raw content** (:155), `sizeBytes` from mailparser size or buffer length (:156), filename fallback `'attachment'` (:154). |
| 161–179 | `toDeliverableAttachments(parsed)` — the byte-carrying twin: `inline` when `contentDisposition === 'inline'` or `related === true` (:168), contentType fallback `application/octet-stream` (:171), `contentBase64` from the raw buffer (:174), bracket-stripped `contentId` (:176). Same sha256 the scanner saw. |
| 181–222 | **`ingestRaw(deps, raw, ctx)`** — the per-message flow: `simpleParser(raw)` (:191) → `authenticate` hook or `UNAUTHENTICATED` (:192) → mint id (:193) → `toInboundMessage` (:194) → **`deps.inbound.process(msg)`** (:195) → `delivered = DELIVERABLE.has(result.disposition)` (:196) → recipients = trimmed envelope `rcptTo` when non-empty, else header `to`, de-duplicated (:200–201) → canonical `messageId` with `${id}@ingest` fallback (:202) → **only if `delivered`**, invoke `deps.deliver` with the full envelope incl. references and byte-carrying attachments (:203–213) → return the `IngestResult` (:214–221). |
| 224–228 | `SmtpIngestServer { listen(port, host?), close(), server }`. |
| 230–291 | **`createSmtpIngestServer(deps, opts)`** — wraps `new SMTPServer({ authOptional: true, banner, onData })` (:246–248). `onData` buffers the stream (:250–253), pulls envelope `mailFrom`/`rcptTo` off `session.envelope` (:254–257), calls `ingestRaw` with the session context (:258–262). Success → `opts.onProcessed?.(result)` then `callback()` (250 accepted) (:263–266). **Failure → `opts.onError?.(err)` then `callback(new Error('451 temporary failure, please retry'))`** (:267–270) — the sending MTA retries, so a transient pipeline/delivery error never destroys mail. Stream errors likewise 451 (:272–275). `listen` resolves/rejects via a one-shot error listener (:281–288); `close` wraps `server.close` (:289). The header doc (:230–237) calls `onProcessed` "the one place a deployment can log what happened to each message… without it, accepted-then-withheld mail vanishes with no operational trace." |

### 1.10 `src/daemon.ts` (77 lines) — the deployed composition root

| Lines | Content |
| --- | --- |
| 1–3 | Imports: `randomUUID`, `createInboundSecurity` + `createSmtpIngestServer` from the package index, `AuthResults`. |
| 5–13 | Header: standalone daemon (run under pm2 / container); accepts mail on `INBOUND_PORT` ("an unprivileged port; an iptables rule redirects public :25 → here" in the pm2 profile — the Docker profile binds :25 directly, §6.2); POSTs deliverable envelopes to webmail `/api/inbound` ("the sole mailbox writer"). **"v1 auth stance: messages are marked authenticated so legitimate mail is delivered rather than held. Real SPF/DKIM/DMARC validation (e.g. via `mailauth`) is the next hardening step — wire it into the `authenticate` hook below."** |
| 15–17 | Env config: `INBOUND_PORT` (default **2525**), `WEBMAIL_INBOUND_URL` (default `http://127.0.0.1:3000/api/inbound`), `SECRET = process.env.INBOUND_SECRET ?? ''`. |
| 19 | **`AUTHENTICATED: AuthResults = { spf:'pass', dkim:'pass', dmarc:'pass', arc:'none' }`** — the hardcoded all-pass v1 stance (§8, risk #1). |
| 21–23 | `clean()` — strips control characters from header-derived values "so one message = one log line, always" (log-injection defence; the `no-control-regex` eslint suppression is deliberate). |
| 25 | `const inbound = createInboundSecurity().service` — default wiring: in-memory store, capturing journal/audit, **empty reviewer roster**, default pipeline config. |
| 27–69 | `createSmtpIngestServer` wiring: UUID-suffixed ids (:30) so ids survive restarts without collision; `authenticate: async () => AUTHENTICATED` (:31); **`deliver`** POSTs the JSON envelope to `WEBMAIL_URL` with headers `content-type: application/json` and **`x-inbound-secret: SECRET`** (:32–37); non-OK responses **throw** (:38–41), which propagates up `ingestRaw` → the SMTP session answers **451** and the sending MTA retries — webmail being down never destroys mail. On 200, the daemon parses `{ delivered, dropped }` and **warns when `delivered === 0` or `dropped` is non-empty** (:43–55) — "accepted on the wire but destroyed (no provisioned active mailbox matched) — historically the most confusing silent-loss path." Banner `threadmail inbound` (:59); `onError` logs ingest errors (:60); `onProcessed` logs one greppable line per message: `disposition=`, `delivered=`, `msgid=`, `from=`, `to=` — all header-derived fields passed through `clean()` (:63–67). |
| 71–77 | Bind `0.0.0.0:PORT`; success logs the listen line, bind failure logs and `process.exit(1)`. |

### 1.11 `src/index.ts` (67 lines)

| Lines | Content |
| --- | --- |
| 1–35 | Barrel exports: all domain modules, application service, port types, in-memory adapters, and the full smtp-ingest surface (`createSmtpIngestServer`, `ingestRaw`, `toInboundMessage`, `toDeliverableAttachments`, and every envelope type). |
| 47–67 | **`createInboundSecurity(overrides = {})`** factory — builds `InMemoryInboundStore` / `CapturingJournal` / `CapturingAudit` unless overridden, `SystemClock`, `SequentialIds`, `DEFAULT_PIPELINE_CONFIG`, **`roster: { reviewers: [] }`** (deny-all by default), `retainInbound: true`. Returns `{ service, store, journal, audit }` so callers/tests can reach the fakes. |

### 1.12 Tests

| File | Lines | Covers |
| --- | --- | --- |
| `tests/unit/inbound-security.test.ts` | 107 | Pipeline dispositions, quarantine workflow, logging/journaling, investigation audit (§7). |
| `tests/unit/bec.test.ts` | 41 | Look-alike detection, high/low-risk scoring, decision record. |
| `tests/unit/sla.test.ts` | 57 | Latency budget boundary, OU rollout, efficacy bar (both failure directions). |
| `tests/unit/smtp-ingest.test.ts` | 167 | MIME mapping, attachment hashing/bytes, envelope-over-header, threading references, quarantine withholding. |
| `tests/unit/smtp-ingest-session.test.ts` | 121 | Full SMTP session over a real socket: EHLO/MAIL/RCPT/DATA/QUIT, duplicate RCPT dedupe, `onProcessed`. |

---

## 2. Domain model

### 2.1 Disposition (severity-ordered union)

`disposition.ts:7–15`. The invariant the whole service leans on: **severity is totally ordered** and `escalate` is an associative, commutative-up-to-ties max, so the pipeline fold is order-insensitive in outcome (though the stage trace preserves order).

| Disposition | Severity | Meaning | Reaches inbox? (`DELIVERABLE`, smtp-ingest.ts:72) |
| --- | --- | --- | --- |
| `deliver` | 0 | Clean | Yes |
| `banner` | 1 | Deliver with a caution banner | Yes |
| `spam` | 2 | Withhold as spam | No |
| `quarantine` | 3 | Hold for named-reviewer release/deny | No |
| `reject` | 4 | Refuse outright (known malware) | No |

### 2.2 InboundMessage / AuthResults

`pipeline.ts:10–25`.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Minted by the adapter (`inb` prefix; UUID-suffixed in the daemon, daemon.ts:30). |
| `from` / `to` | `string` / `string[]` | Header-derived; envelope recipients live on `AuthContext.rcptTo`, not here. |
| `subject` / `body` | `string` | Body is HTML when present, else text (smtp-ingest.ts:100–102). |
| `auth` | `AuthResults` | spf/dkim/dmarc/arc verdicts; the daemon currently hardcodes all-pass (daemon.ts:19). |
| `attachments` | `{ filename, sha256, sizeBytes }[]` | Metadata only — purity invariant; bytes are on `DeliverableAttachment.contentBase64`. |

### 2.3 PipelineConfig defaults

`pipeline.ts:47–53`.

| Field | Default | Requirement |
| --- | --- | --- |
| `spamThreshold` | `5` | SYS-INB-002 (spam engine on, allowlists minimized) |
| `sandboxEnabled` | `true` | SYS-INB-003 |
| `maliciousHashes` | `[]` | AV/sandbox feed of sha256s → `reject` |
| `dangerousExtensions` | `['exe','scr','js','vbs','bat','cmd','jar']` | → `quarantine` |
| `contentRules` | `[]` | SYS-INB-007 phrase rules |

### 2.4 QuarantineEntry state machine

`quarantine.ts:7–18`. States: `pending_review` → (`released` | `denied`), both terminal.

Invariants (all domain-enforced):
- Only roster members transition entries — `assertReviewer` throws `PermissionDeniedError` (quarantine.ts:29–33).
- Only `pending_review` entries can be released/denied — `ValidationError` otherwise (quarantine.ts:43–45, 57–59).
- Transitions are immutable copies stamped with `reviewedBy`/`reviewedAt`/`reviewNote` (quarantine.ts:46, 60).
- The default roster is **empty** (index.ts:63), i.e. deny-all until a deployment names reviewers (the admin console names `admin@acme.com`, §6.1).

### 2.5 BecSignals / BecVerdict

`bec.ts:9–24`. Additive weights, capped at 1.0 (bec.ts:83):

| Signal | Weight | Condition |
| --- | --- | --- |
| Exec impersonation | +0.5 | Display name exactly matches a `knownExecutives` entry (case-insensitive, trimmed) AND `fromDomain ≠ ownDomain` (bec.ts:56–63) |
| Look-alike domain | +0.3 | Levenshtein distance 1–2 from `ownDomain`, not equal (bec.ts:41–47, 65–68) |
| Reply-To mismatch | +0.2 | `replyToDomain` present and ≠ `fromDomain` (bec.ts:70–76) |
| Urgent-financial language | +0.3 | `URGENT_FINANCIAL` regex on subject or body (bec.ts:49–50, 78–81) |

Risk bands: `high` ≥ 0.7, `medium` ≥ 0.4, else `low` (bec.ts:84).

### 2.6 SLA types

`sla.ts`. `SandboxBudget` default 5 min (:15); `RolloutStage` per-OU flags with unknown-OU = disabled (:28); `ThreatSample` → `EfficacyResult` with the dual bar `blockRate ≥ 0.999 && falsePositiveRate ≤ 0.001` (:48–49, 63).

### 2.7 DispositionLogEntry

`ports/outbound/ports.ts:12–22` — the searchable trace record (SYS-INB-006): identity fields + `disposition` + `reasons[]` (only non-deliver stages, formatted `stage:reason`, inbound-service.ts:45–47) + timestamp.

---

## 3. Application logic

### 3.1 `process()` — the pipeline fold plus side effects

`application/inbound-service.ts:42–79`, in exact order:

1. **Pure verdict** — `runPipeline(msg, config)` (:43). Inside (pipeline.ts:135–146): run auth → spam → sandbox → content, fold `disposition = escalate(disposition, stage.disposition)` from `deliver` upward, recover `spamScore` from the `score=N` reason string.
2. **Reasons** — every stage that didn't say `deliver` contributes `"{stage}:{reason}"` (:45–47), e.g. `authentication:dmarc-fail; sandbox:dangerous-ext:setup.exe`.
3. **Disposition log** — always appended, for every message, whatever the verdict (:49–59). This is the SYS-INB-006 tracing surface.
4. **Journal** — when `retainInbound` (default true), hand `messageId + disposition` to the `JournalPort` (:61–63). This is deliberately the SYS-INB-005 seam toward compliance-archival — contracts-only, so it's a port here, not an import of the other service.
5. **Quarantine** — only for a `quarantine` verdict: a `pending_review` entry with the joined reasons (fallback `'policy-match'`) and a `quar`-prefixed id (:65–76).
6. Return `{ disposition, pipeline, quarantineId? }` (:78).

Note what `process()` does **not** do: it never delivers mail (delivery is the adapter's job, gated by `DELIVERABLE`), and it never calls `evaluateBec`/`evaluateEfficacy` (§8).

### 3.2 Quarantine review

`releaseQuarantine`/`denyQuarantine` (:85–97) are thin: `requireEntry` (NotFoundError on unknown id, :119–123) → domain transition (which enforces roster + state) → `putQuarantine` upsert of the new immutable entry. All authorization lives in the domain (`assertReviewer`), so no adapter can skip it.

### 3.3 Search and investigation audit

- `searchDispositions({ text?, disposition? })` (:99–105) delegates to the store; the in-memory impl does exact-disposition + case-insensitive substring over from/to/subject/messageId (in-memory.ts:35–48).
- `viewForInvestigation` (:107–117) is the SYS-INB-009 control: blank/whitespace justification → `ValidationError`; otherwise the access is recorded (user, message, justification, timestamp) through `AuditPort`. Note it records intent but does not itself return content — the content view is the caller's, this is the mandatory audit gate.

### 3.4 BEC scoring

`evaluateBec` (bec.ts:52–86) is a pure function of `BecSignals` — deliberately independent of `InboundMessage` (it needs display name and reply-to domain, which the pipeline message doesn't carry). Wiring it in would mean extending `toInboundMessage` or scoring at the adapter where `ParsedMail` still has `from.value[0].name` and `replyTo`. Today nothing calls it outside tests.

---

## 4. Ports & adapters

```
                    ┌────────────────────────────────────────────┐
   SMTP :25 ───────▶│ adapters/inbound/smtp-ingest.ts            │
   (smtp-server)    │  parse (mailparser) → authenticate hook    │
                    │  → InboundSecurityService.process()        │
                    │  → DELIVERABLE? deliver(envelope) : withhold│
                    └───────┬───────────────────────┬────────────┘
                            │ inbound port (Pick<…,'process'>)   │ Deliver callback (composition-root wired;
                            ▼                                    ▼  daemon POSTs to webmail /api/inbound)
                    ┌──────────────────────────────┐
                    │ application/inbound-service   │
                    └───┬──────────┬──────────┬────┘
                        ▼          ▼          ▼
                 InboundStore  JournalPort  AuditPort     (+ Clock, IdGenerator)
                 (in-memory)  (Capturing…)  (Capturing…)
```

- **Inbound port**: the SMTP adapter depends only on `Pick<InboundSecurityService, 'process'>` (smtp-ingest.ts:75) — tests substitute a two-line fake.
- **Outbound ports**: `InboundStore`, `JournalPort`, `AuditPort`, `Clock`, `IdGenerator` (ports.ts:4–41). All default to the in-memory/capturing adapters via `createInboundSecurity` (index.ts:47–67).
- **`Deliver` and `Authenticate`** are *function-typed ports* on the adapter itself (smtp-ingest.ts:49, 67): mailbox composition and auth verification are injected, never imported — SYS-ARCH-002 is preserved because the mailbox hand-off is an HTTP POST performed by the composition root (daemon.ts:32–56), not a package import.

---

## 5. Persistence ("DB") schema

**This service has no database.** Every store is an in-process, `Map`/array-backed structure; nothing is durable on disk today. A daemon restart loses all of it.

| Store | Structure | Contents | Durability |
| --- | --- | --- | --- |
| `InMemoryInboundStore.log` | `DispositionLogEntry[]` (in-memory.ts:28) | One append-only row per processed message: id `disp-N`, messageId, from/to/subject, disposition, `stage:reason[]`, timestamp | **None** — process memory |
| `InMemoryInboundStore.quarantine` | `Map<string, QuarantineEntry>` (in-memory.ts:29) | Keyed by `quar-N` id; state machine per §2.4 | **None** |
| `CapturingJournal.journaled` | `{ messageId, disposition }[]` (in-memory.ts:64) | The SYS-INB-005 retention hand-off — in production this should reach compliance-archival; today it's a captured array | **None** |
| `CapturingAudit.accesses` | `{ userId, messageId, justification, at }[]` (in-memory.ts:71) | SYS-INB-009 access log | **None** |

Consequences worth stating plainly: the deployed daemon (daemon.ts:25) builds this in-memory profile, so **quarantined messages, disposition history, and audit records vanish on container restart** — and since only the deliverable envelope is POSTed to webmail, a quarantined message's *content* is only ever held in memory (the pipeline message is not persisted at all; the store holds metadata + reasons). Release in the admin console therefore cannot re-deliver original daemon-quarantined content (and the admin console's quarantine store is a *different* in-memory instance anyway — see §6.3).

---

## 6. UI & deployment flow

### 6.1 Admin console — quarantine review (UI-QUAR)

All paths under `apps/admin-console/`:

- **Composition** — `lib/platform.ts:94–97` builds `createInboundSecurity({ config: DEFAULT_PIPELINE_CONFIG, roster: { reviewers: ['admin@acme.com'] } }).service`, held on `globalThis.__adminPlatform` to survive dev HMR (:54, 112–113). `ensureSecuritySeeded()` (:116–136) seeds two quarantined messages so the queue is populated: `seed-spoof` (all-auth-fail + spammy wording → the auth stage's `quarantine` wins) and `seed-malware` (clean auth, `invoice.exe` → sandbox `quarantine`).
- **Page** — `app/(admin)/quarantine/page.tsx` (server component, `force-dynamic` :14): seeds, calls `platform.inbound.listQuarantine()` (:27), badges the pending count (:28, 35), renders a table of messageId / reason / status badge (`STATE_LABEL`, :16–23) / per-row `<QuarantineActions id state />` (:110).
- **Actions client** — `components/quarantine-actions.tsx`: for non-pending entries renders "Reviewed" with no buttons (:26–28); for `pending_review`, Release + Deny buttons in a `useTransition` (:14–24) calling the server actions, then announcing the outcome in a **polite `role="status"` live region** (:53–55) and `router.refresh()`.
- **Server actions** — `lib/security-actions.ts`: `releaseQuarantine`/`denyQuarantine` resolve the actor from the session (`getActor()`, silently no-op when absent — see §8 #9), call `platform.inbound.releaseQuarantine(id, actor.email, 'released via admin console')` (:13) / `denyQuarantine(...)` (:20), then `revalidatePath('/quarantine')`. ✅ FIXED (2026-08-04): the actions used to pass `actor.userId` against an email-keyed roster, so `assertReviewer` threw `PermissionDeniedError` for every real admin — `InboundDeps` gained an optional `rosterProvider` (dynamic roster wins over the static one, `application/inbound-service.ts:34,110`; tests "dynamic reviewer roster"), the console derives reviewers from ACTIVE `super_admin`/`delegated_admin` emails (`lib/platform.ts:95-112`), and the actions now pass `actor.email`.
- **Sandboxed preview** — `components/quarantine-preview.tsx` (UI-RISK-13): read-only preview through `sanitizeEmailHtml` (:31), lock-icon caption "Links and scripts are disabled" (:46–49), and **separately-confirmed** Release vs Deny via a `role="alertdialog"` confirmation step (:67–96) so Deny can never be mistaken for Release. (Currently exercised by tests; the quarantine page table does not yet embed it.)
- **Nav** — `components/admin-nav.tsx:26` (`/quarantine`, ShieldAlert icon).

### 6.2 Deployed inbound daemon flow (production)

```
Internet MTA ──:25──▶ inbound container (deploy/docker/Dockerfile.daemon)
                        └─ tsx services/inbound-security/src/daemon.ts
                             SMTP accept → mailparser → authenticate = AUTHENTICATED (v1)
                             → InboundSecurityService.process()  [in-memory profile]
                             → disposition ∈ {deliver, banner}?
                                  yes → POST http://webmail:3000/api/inbound
                                        headers: x-inbound-secret: $INBOUND_SECRET
                                  no  → withhold (log line only; store is in-memory)
                             any error → SMTP 451 → sender retries
webmail /api/inbound (apps/webmail/app/api/inbound/route.ts)
  • 401 unless x-inbound-secret === process.env.INBOUND_SECRET (:76–79)
  • validate payload, decode base64 attachments, 30 MiB cap → 413/400 (:6–7, 42–65, 93–98)
  • recipients filtered to provisioned ACTIVE users (identity directory) (:100–103)
  • per recipient: mailboxFor(rcpt).service.receive({...})  (:112–123)
    — MailboxService.receive at services/mailbox/src/application/mailbox-service.ts:105
  • returns { delivered, dropped }; drops are logged as mail destruction (:126–138)
    and the daemon re-logs them container-side (daemon.ts:50–55)
```

- **Image** — `deploy/docker/Dockerfile.daemon`: node 20-alpine, `pnpm install --frozen-lockfile`, `ENV INBOUND_PORT=25`, `EXPOSE 25`, `CMD pnpm exec tsx services/inbound-security/src/daemon.ts` (:17–20). Binds :25 as root in-container ("no host setcap needed", :3–4). `MEDIASOUP_WORKER_BIN=/bin/true` skips the unrelated huddle-sfu native build on musl (:13).
- **Compose** — `deploy/compose/docker-compose.prod.yml:88–100`: service `inbound`, image `mailbox-inbound`, `INBOUND_PORT=25`, `INBOUND_SECRET` required from `.env` (:95), `WEBMAIL_INBOUND_URL=http://webmail:3000/api/inbound` (:96), host port mapping `'25:25'` (:98), `depends_on: webmail`. The same `INBOUND_SECRET` reaches webmail/admin via the `x-app-env` anchor (:26), and the admin container reuses `WEBMAIL_INBOUND_URL` to deliver welcome emails (:80–82) — webmail stays the sole mailbox writer.

### 6.3 Two disjoint service instances — read this before debugging

The **daemon's** `InboundSecurityService` (daemon.ts:25) and the **admin console's** (platform.ts:94–97) are separate processes with separate in-memory stores. Mail quarantined by the deployed daemon is *not* what the admin console's quarantine page lists (that page shows its own seeded/in-process entries). Until stores are made durable and shared, the admin quarantine UI is a working demonstration of the review workflow, not an operational window onto the daemon.

---

## 7. Tests & enforced invariants

`pnpm --filter @email-platform/inbound-security test:unit` (vitest; `FakeClock` from `@email-platform/testkit`).

### `tests/unit/inbound-security.test.ts`
| Invariant | Where |
| --- | --- |
| Clean authenticated mail → `deliver` | :26–29 |
| DMARC fail → `quarantine` | :31–34 |
| Spam terms stack past threshold → `spam`, `spamScore ≥ 5` | :36–43 |
| Known-malware hash → `reject`; dangerous extension → `quarantine` | :45–59 |
| Non-roster reviewer rejected; roster release records reviewer + state | :62–79 |
| Every message logged searchably (text + disposition filters); `retainInbound` journals all | :82–97 |
| Blank justification rejected; access recorded with justification | :99–107 |

### `tests/unit/bec.test.ts`
| Invariant | Where |
| --- | --- |
| Distance-≤2 cousins flagged; self and distant domains not | :5–9 |
| Exec spoof + reply-to mismatch + urgent language → `high`, ≥3 reasons | :11–23 |
| Normal internal mail → `low` | :25–35 |
| Decision record: built-in engine, third-party rationale present | :37–40 |

### `tests/unit/sla.test.ts`
| Invariant | Where |
| --- | --- |
| Budget boundary inclusive at exactly 5 min, exclusive at +1 ms | :10–13 |
| OU rollout honours flags; unknown OU disabled | :15–23 |
| Efficacy passes at 99.95 % block / 0.05 % FP | :27–35 |
| Fails on low block rate; fails on high FP even at 100 % block | :37–56 |

### `tests/unit/smtp-ingest.test.ts`
| Invariant | Where |
| --- | --- |
| MIME → InboundMessage mapping; attachment sha256("hello") exact | :60–75 |
| Deliverable attachments round-trip bytes via base64 with the same sha256 the scanner saw | :77–95 |
| Deliver path invokes `deliver`; Message-ID canonicalized bracket-free | :97–111 |
| **Envelope RCPT beats To header** (Bcc-style recipient absent from headers) | :113–123 |
| Header fallback when envelope empty | :125–129 |
| References + In-Reply-To propagate bracket-free for threading | :131–146 |
| Attachment bytes + contentType reach the envelope | :148–155 |
| `quarantine` verdict → `delivered: false`, `deliver` never called, quarantineId surfaced | :157–166 |

### `tests/unit/smtp-ingest-session.test.ts`
| Invariant | Where |
| --- | --- |
| Full socket session (220/EHLO/MAIL/RCPT/DATA/354/250/QUIT) against an ephemeral port | :81–106 |
| Duplicate RCPT TO (case-varied) delivers **once**; envelope recipient wins over header | :96–111 |
| `onProcessed` fires with disposition/from/messageId/recipients | :112–119 |

### Admin-console side
`apps/admin-console/test/quarantine-actions.test.tsx` (51 lines): reviewed entries show no buttons (:24–28); pending entries expose Release/Deny with a polite live region (:30–36); release calls the server action with the id and announces the outcome (:38–45); axe-clean (:47–50). `test/admin-surfaces.test.tsx` exercises `QuarantinePreview` (import at :4).

---

## 8. Risks / gaps

1. **Daemon hardcodes all-pass authentication (the big one).** `daemon.ts:19` marks every message `spf/dkim/dmarc: 'pass'`, so the auth stage (pipeline.ts:75–87) can never fire in production — no DMARC quarantine, no spoof spam-marking, no unauthenticated banner. Documented v1 stance with a TODO to wire `mailauth` into the `authenticate` hook (daemon.ts:10–12, smtp-ingest.ts:63–66). Until then the deployed filter is effectively spam-terms + sandbox + content rules only.
2. **BEC engine not wired into `process()`.** `evaluateBec` (bec.ts:52) is tested and complete but nothing outside tests calls it; `InboundMessage` doesn't even carry display name/reply-to, so integration requires adapter-level scoring. SYS-INB-008's *engine* exists; its *enforcement* does not.
3. **SLA/efficacy modules not wired either.** `withinLatencyBudget`, `sandboxEnabledForOu` (per-OU rollout), and `evaluateEfficacy` (sla.ts) have no production caller — no measurement pipeline feeds `ThreatSample`s, and `PipelineConfig.sandboxEnabled` is global, ignoring the OU-staged rollout the SLA module models.
4. **`spamScore` string round-trip.** `runPipeline` re-derives the numeric score by parsing `stages[1].reason.split('=')[1]` (pipeline.ts:144) — brittle coupling to the reason format at :97 and to spam being index 1. A stage reorder or reason rewording silently yields `NaN`/0.
5. **Nothing durable.** Quarantine entries, disposition log, journal capture, and audit log all live in process memory (§5) — a restart erases the review queue and the SYS-INB-005/006/009 evidence trail. The capturing journal also never actually reaches compliance-archival in any composition today.
6. **Quarantine holds metadata only.** Neither the daemon nor the store persists the raw message for quarantined mail, so "release" cannot re-deliver original content (and the admin console's release operates on a *different* in-memory instance than the daemon's — §6.3). Release currently flips state; it does not deliver.
7. **Daemon roster is empty.** `createInboundSecurity()` defaults `reviewers: []` (index.ts:63) and daemon.ts doesn't override it, so no principal could ever release daemon-held mail even if the stores were shared.
8. **Naive spam/content matching.** Substring matching over subject+body means `SPAM_TERMS`/`contentRules` hit inside HTML markup, quoted text, and URLs; raw-IP regex misses IPv6 and obfuscated forms. Fine for the current profile, not an efficacy-bar engine (SYS-NFR-017 is aspirational until #3 closes).
9. **Silent no-op on missing actor.** `security-actions.ts:9,15` return silently when `getActor()` is null — the UI shows a success-shaped refresh with nothing changed. Low-severity UX trap.
10. **`viewForInvestigation` audits but does not gate.** It records the justification (SYS-INB-009) yet returns nothing and protects nothing — any content-view code path could skip calling it; there's no enforcement that viewing goes through the audit.
