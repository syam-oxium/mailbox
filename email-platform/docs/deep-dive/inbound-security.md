# inbound-security — Deep Dive

> The MX-facing inbound mail defence: a deterministic four-stage filter pipeline (authentication, spam, attachment sandbox, content compliance) with quarantine review, disposition logging, journaling hand-off, an anti-BEC engine, scanning SLAs, and a real SMTP ingest daemon that feeds webmail. Implements **CAP-INB** (spec §4.10), acceptance criteria **SYS-INB-001…009**, plus **SYS-NFR-015** (sandbox latency budget) and **SYS-NFR-017** (threat-block efficacy). Architecture constraints: **SYS-ARCH-002** (contracts-only cross-service, no shared DB), **SYS-ARCH-003 / SYS-ENG-001** (hexagonal ports & adapters, dependency direction enforced by dependency-cruiser).

All paths below are relative to `services/inbound-security/` unless absolute.

---

## 1. Source map

Ten source files + five test files at the time of the original audit. Domain is pure (no I/O); the application service orchestrates over outbound ports; `daemon.ts` is the deployed composition root. ✅ FIXED (2026-08-04): three source files + three test files were added — `src/adapters/outbound/file-store.ts` (durable `FileInboundStore`), `src/adapters/inbound/verifier-auth.ts` (real SPF/DKIM/DMARC bridge for the daemon), and `RandomIds` in `in-memory.ts`; `smtp-ingest.ts` gained quarantine forwarding — see §1.13.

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

### 1.3 `src/domain/quarantine.ts` (71 lines)

Release/deny review workflow with named reviewers (SYS-INB-004).

| Lines | Content |
| --- | --- |
| 1–5 | Header + imports of `ValidationError`, `PermissionDeniedError` from `@email-platform/domain-core`. |
| 7 | `QuarantineState = 'pending_review' \| 'released' \| 'denied'`. |
| 9–28 | `QuarantineEntry` — `id`, `messageId`, `reason`, `state`, `quarantinedAt`, optional `reviewedBy`/`reviewedAt`/`reviewNote`. ✅ FIXED (2026-08-04): extended with optional envelope metadata `from`/`to`/`subject` (reviewer display; `to` is what a release re-delivers to) and **`contentRef`** — the retained-content blob id in the composing app's blob store; "without it a release is a state transition only — the mail cannot be re-delivered". Legacy entries lack all four. |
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

### 1.6 `src/application/inbound-service.ts` (126 lines at audit time; since extended)

The use-case orchestrator. ✅ FIXED (2026-08-04): two methods were added for the webmail-owned durable quarantine — `recordQuarantine(input)` (records a quarantine decided ELSEWHERE, i.e. by the MX daemon's pipeline, carrying `from`/`to`/`subject`/`contentRef` so a later release is an actual re-delivery; validates non-blank `messageId`/`reason`) and `purgeExpiredQuarantine(olderThanDays)` (drops entries older than the retention window and **returns** the removed entries so the caller can delete their content blobs — the store never sees blob bytes; throws `ValidationError` on a non-positive window). `InboundDeps` also carries the optional `rosterProvider` (dynamic roster consulted instead of the static `roster`; see §6.1).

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
| 24–33 | `InboundStore` — `appendLog`, `searchLog({ text?, disposition? })`, `putQuarantine`, `getQuarantine`, `listQuarantine`. ✅ FIXED (2026-08-04): plus `removeQuarantine(id)` (retention expiry; missing ids are a no-op). |
| 33–36 | `JournalPort { journal(messageId, disposition) }` — SYS-INB-005 hand-off to archival. |
| 38–41 | `AuditPort { recordAccess(userId, messageId, justification, at) }` — SYS-INB-009. |

### 1.8 `src/adapters/outbound/in-memory.ts` (80 lines)

| Lines | Content |
| --- | --- |
| 12–16 | `SystemClock` — `new Date()`. |
| 18–25 | `SequentialIds` — per-prefix counter map producing `prefix-1`, `prefix-2`, … (resets on restart; see §8). ✅ FIXED (2026-08-04): a `RandomIds` (UUID-suffixed) class was added for durable deployments — over a persisted `FileInboundStore` a restarted sequential counter would collide with and overwrite existing entries. `InMemoryInboundStore` also gained `removeQuarantine`. |
| 27–61 | `InMemoryInboundStore` — `log: DispositionLogEntry[]` (:28) + `quarantine: Map<string, QuarantineEntry>` (:29). `searchLog` filters by exact disposition and case-insensitive substring over `from + to + subject + messageId` (:39–48). `putQuarantine` is an upsert by id (:50–52); `listQuarantine` returns insertion order (:58–60). |
| 63–68 | `CapturingJournal` — appends `{ messageId, disposition }` to a public array (test spy + default wiring). |
| 70–80 | `CapturingAudit` — appends `{ userId, messageId, justification, at }`. |

### 1.9 `src/adapters/inbound/smtp-ingest.ts` (291 lines at audit time; now 329) — the real SMTP adapter

The one network-facing adapter in these three services. Uses `smtp-server` and `mailparser`.

✅ FIXED (2026-08-04): quarantine forwarding was added. `QuarantinedMessage extends DeliverableMessage` with `disposition: 'quarantine'` + `reasons[]`; `IngestDeps` gained an optional `forwardQuarantined: ForwardQuarantined` hook, and `ingestRaw` now, on a `quarantine` verdict, hands the **full deliverable envelope** (content + attachments) plus the pipeline's non-deliver `stage:reason` strings to it — so a reviewer sees why the mail was held and a release re-delivers exactly what arrived. `IngestResult` gained `forwarded: boolean`. Rejected mail is NEVER forwarded — a reject is final. The `Authenticate` hook now also receives the already-parsed `ParsedMail` as a third argument (avoids a second parse), and its doc points at `createVerifierAuthenticate` as the production injection.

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

### 1.10 `src/daemon.ts` (92 lines) — the deployed composition root

✅ FIXED (2026-08-04): the v1 all-pass auth stance is GONE — the daemon now wires **real SPF/DKIM/DMARC over live DNS** and **forwards quarantined mail to webmail for durable retention**.

| Lines | Content |
| --- | --- |
| 1–3 | Imports: `randomUUID`; **`AuthVerifier, NodeDns` from `@email-platform/auth-email`** (public-barrel import — the same cross-service composition pattern huddle-sfu uses for `@email-platform/huddle`, allowed by no-cross-service-internals); `createInboundSecurity`, `createSmtpIngestServer`, `createVerifierAuthenticate` from the package index. |
| 5–18 | Header: standalone daemon (run under pm2 / container); accepts mail on `INBOUND_PORT` (an unprivileged port; an iptables rule redirects public :25 → here in the pm2 profile — the Docker profile binds :25 directly, §6.2); POSTs the envelope to webmail `/api/inbound` ("the sole mailbox writer") — deliver/banner mail for filing, **quarantined mail (disposition + reasons attached) for durable retention and reviewer release**; rejected mail is final and never forwarded. Auth stance: "REAL SPF/DKIM/DMARC over live DNS via @email-platform/auth-email's AuthVerifier … Verification failure/timeout degrades to all-`none` (delivered with a banner) — infrastructure trouble never fabricates a pass (spoof slips through) or a fail (legit mail held)." Known v1 limits: SPF is the IPv4 subset (a/mx/ptr skipped) and DKIM canonicalization is simplified, so DMARC quarantine effectively gates on SPF alignment — exactly the forged-From case. |
| 20–22 | Env config: `INBOUND_PORT` (default **2525**), `WEBMAIL_INBOUND_URL` (default `http://127.0.0.1:3000/api/inbound`), `SECRET = process.env.INBOUND_SECRET ?? ''`. |
| 24–35 | `postToWebmail(payload)` — shared POST helper (`content-type: application/json` + **`x-inbound-secret: SECRET`**); non-2xx **throws**, which propagates up `ingestRaw` → the SMTP session answers **451** and the sending MTA retries — webmail being down never destroys mail. |
| 37–39 | `clean()` — strips control characters from header-derived values "so one message = one log line, always" (log-injection defence; the `no-control-regex` eslint suppression is deliberate). |
| 41 | `const inbound = createInboundSecurity().service` — default wiring: in-memory store, capturing journal/audit, empty roster, default pipeline config. The daemon-local store/roster no longer matter for review: quarantine review lives webmail-side (§6.3). |
| 43–84 | `createSmtpIngestServer` wiring: UUID-suffixed ids (:46); **`authenticate: createVerifierAuthenticate(new AuthVerifier(new NodeDns()), { onDegraded })`** (:47–49) — degradations log a `[inbound] auth degraded to none:` warning; **`forwardQuarantined`** POSTs the quarantined envelope to the same webmail endpoint with the same secret (:52–54); **`deliver`** POSTs and then parses `{ delivered, dropped }`, **warning when `delivered === 0` or `dropped` is non-empty** (:55–70) — "accepted on the wire but destroyed (no provisioned active mailbox matched) — historically the most confusing silent-loss path." Banner `threadmail inbound` (:73); `onError` logs ingest errors (:74); `onProcessed` logs one greppable line per message: `disposition=`, `delivered=`, **`forwarded=`**, `msgid=`, `from=`, `to=` — all header-derived fields passed through `clean()` (:77–82). |
| 86–92 | Bind `0.0.0.0:PORT`; success logs the listen line, bind failure logs and `process.exit(1)`. |

### 1.11 `src/index.ts` (67 lines at audit time; since extended)

| Lines | Content |
| --- | --- |
| 1–48 | Barrel exports: all domain modules, application service, port types, in-memory adapters, and the full smtp-ingest surface (`createSmtpIngestServer`, `ingestRaw`, `toInboundMessage`, `toDeliverableAttachments`, and every envelope type). ✅ FIXED (2026-08-04): now also exports `RandomIds`, `FileInboundStore`, `ForwardQuarantined`/`QuarantinedMessage`, and the verifier-auth surface (`createVerifierAuthenticate`, `verdictToAuthResults`, `normalizeSenderIp`, `UNVERIFIED`, `DEFAULT_VERIFY_TIMEOUT_MS`, `VerifierAuthenticateOptions`). |
| — | **`createInboundSecurity(overrides = {})`** factory — builds `InMemoryInboundStore` / `CapturingJournal` / `CapturingAudit` unless overridden, `SystemClock`, `SequentialIds`, `DEFAULT_PIPELINE_CONFIG`, **`roster: { reviewers: [] }`** (deny-all by default), `retainInbound: true`. Returns `{ service, store, journal, audit }` so callers/tests can reach the fakes. |

### 1.12 Tests

| File | Lines | Covers |
| --- | --- | --- |
| `tests/unit/inbound-security.test.ts` | 107 | Pipeline dispositions, quarantine workflow, logging/journaling, investigation audit (§7). |
| `tests/unit/bec.test.ts` | 41 | Look-alike detection, high/low-risk scoring, decision record. |
| `tests/unit/sla.test.ts` | 57 | Latency budget boundary, OU rollout, efficacy bar (both failure directions). |
| `tests/unit/smtp-ingest.test.ts` | 167 | MIME mapping, attachment hashing/bytes, envelope-over-header, threading references, quarantine withholding. |
| `tests/unit/smtp-ingest-session.test.ts` | 121 | Full SMTP session over a real socket: EHLO/MAIL/RCPT/DATA/QUIT, duplicate RCPT dedupe, `onProcessed`. |
| `tests/unit/verifier-auth.test.ts` | new (2026-08-04) | Verdict mapping (`neutral`/`temperror`/`permerror` → `none`), IPv6-mapped-IPv4 normalization, degrade-to-`UNVERIFIED` on throwing/hung verifier and missing From domain, and end-to-end runs of the real `AuthVerifier` over an in-memory zone (aligned pass; spoofed From → dmarc fail — the quarantine gate). |
| `tests/unit/quarantine-store.test.ts` | new (2026-08-04) | `recordQuarantine` (envelope metadata + contentRef; blank messageId/reason rejected), `purgeExpiredQuarantine` (drops + returns expired; non-positive window rejected), and `FileInboundStore` durability: Date round-trip across instances (restart survival), mtime cross-process reload, durable `removeQuarantine`, corrupt-file THROWS instead of reading empty. |
| `tests/unit/ingest-forwarding.test.ts` | new (2026-08-04) | `forwardQuarantined` receives content + recipients + pipeline reasons on quarantine; deliverable mail never forwarded; a reject is final (neither delivered nor forwarded); without the dep, quarantine still withholds (legacy behavior). |

### 1.13 New source files — quarantine retention + real daemon auth (✅ FIXED 2026-08-04)

| File | What it is |
| --- | --- |
| `src/adapters/inbound/verifier-auth.ts` (133 lines) | Bridges auth-email's `AuthVerifier` into the ingest `Authenticate` hook. `createVerifierAuthenticate(verifier, { timeoutMs?, onDegraded? })`: parses (or reuses) the MIME, extracts the From domain and **raw** header values from mailparser's `headerLines` (DKIM's `b=`/`bh=` must reach the verifier byte-intact), normalizes `::ffff:` IPv6-mapped peer IPs, calls `verifier.verify` under a wall-clock budget (`DEFAULT_VERIFY_TIMEOUT_MS = 5000`), and maps the contract `AuthVerdict` onto the pipeline's `AuthResults` via `verdictToAuthResults` — `neutral`/`temperror`/`permerror` collapse to `none` (neutral IS no-assertion; temperror is infrastructure noise; permerror must not spam-flag a sender for a syntax mistake); ARC always `none`. **Any failure degrades to `UNVERIFIED` (all-`none`)** — never a fabricated pass or fail. SPF evaluates the MAIL FROM domain per RFC 7208, falling back to the From domain when no envelope exists. |
| `src/adapters/outbound/file-store.ts` (174 lines) | `FileInboundStore` — durable `InboundStore` (SYS-INB-004/006): disposition log + quarantine entries as JSON files under a directory, via a private `JsonKeyedStore` copy (identity-directory semantics: atomic temp+rename 0600, serialized writes, mtime-aware cross-process reload, ENOENT = empty, **any other read error / corrupt JSON THROWS** — a silently-empty quarantine store would drop held mail). Date fields round-trip as ISO strings. Holds **metadata only**; retained message content lives in the composing app's blob store via `entry.contentRef`. Pair with `RandomIds`. |
| (auth-email) `services/auth-email/src/adapters/outbound/node-dns.ts` | The live-DNS adapter the daemon composes — see the auth-email deep-dive. |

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
| `auth` | `AuthResults` | spf/dkim/dmarc/arc verdicts. ✅ FIXED (2026-08-04): the daemon no longer hardcodes all-pass — it injects `createVerifierAuthenticate(new AuthVerifier(new NodeDns()))` (real SPF/DKIM/DMARC over live DNS; failure degrades to all-`none`, §1.13). |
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
- The default roster is **empty**, i.e. deny-all until a deployment names reviewers. The operational composition (webmail, which owns the durable quarantine — §5) supplies a dynamic `rosterProvider`: the live directory's ACTIVE `super_admin`/`delegated_admin` users, keyed by **email** (`apps/webmail/lib/platform.ts`).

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

**This service has no database.** ✅ FIXED (2026-08-04) for the quarantine: a durable `FileInboundStore` now exists (§1.13) and the **webmail composition owns the operational quarantine** — entries + disposition log persist as JSON under `<IDENTITY_STORE_DIR>/quarantine` (`/data/quarantine` in prod) with retained message content as blobs under `/data/quarantine/content` (see data-stores.md). The daemon's own default profile remains in-memory, but it now *forwards* quarantined mail (content + reasons) to webmail, so nothing review-relevant depends on daemon-local memory anymore.

| Store | Structure | Contents | Durability |
| --- | --- | --- | --- |
| `FileInboundStore` (webmail-owned quarantine) | `quarantine.json` + `disposition-log.json` under `/data/quarantine` (file-store.ts) | `QuarantineEntry` incl. `from`/`to`/`subject`/`contentRef`; content blobs in `/data/quarantine/content` | **Durable** — atomic 0600 writes, mtime reload, fail-loud on corruption |
| `InMemoryInboundStore.log` | `DispositionLogEntry[]` (in-memory.ts) | One append-only row per processed message: messageId, from/to/subject, disposition, `stage:reason[]`, timestamp | **None** — process memory (daemon default) |
| `InMemoryInboundStore.quarantine` | `Map<string, QuarantineEntry>` (in-memory.ts) | State machine per §2.4 | **None** (daemon default; operationally superseded by the forward-to-webmail path) |
| `CapturingJournal.journaled` | `{ messageId, disposition }[]` (in-memory.ts) | The SYS-INB-005 retention hand-off — in production this should reach compliance-archival; today it's a captured array | **None** |
| `CapturingAudit.accesses` | `{ userId, messageId, justification, at }[]` (in-memory.ts) | SYS-INB-009 access log | **None** |

Consequences, updated: the daemon's **disposition history, journal capture, and audit records** still vanish on container restart (only its log lines persist). ✅ FIXED (2026-08-04): quarantined mail no longer does — `ingestRaw` forwards the full envelope + reasons to webmail `/api/inbound` (`disposition: 'quarantine'`), webmail records a durable entry with a `contentRef` blob, and a reviewer release **re-delivers the retained content** through webmail's shared filing path (`apps/webmail/lib/inbound-filing.ts`). Expired entries are purged by webmail's 60 s pump (`QUARANTINE_DAYS`, default 30), deleting their content blobs.

---

## 6. UI & deployment flow

### 6.1 Admin console — quarantine review (UI-QUAR)

All paths under `apps/admin-console/`:

- **Composition** — `lib/platform.ts` builds `createInboundSecurity({ config: DEFAULT_PIPELINE_CONFIG, roster: { reviewers: [] }, rosterProvider })` — the static roster is a fallback only; the `rosterProvider` derives reviewers from ACTIVE `super_admin`/`delegated_admin` emails via `identity.service.listUsers()` — held on `globalThis.__adminPlatform` to survive dev HMR. This in-process instance is now the **local-dev fallback only** (§6.3). `ensureSecuritySeeded()` seeds two quarantined messages so the fallback queue is populated: `seed-spoof` (all-auth-fail + spammy wording → the auth stage's `quarantine` wins) and `seed-malware` (clean auth, `invoice.exe` → sandbox `quarantine`); ✅ FIXED (2026-08-04): it runs only when `quarantineSource() === 'local'`.
- **Page** — `app/(admin)/quarantine/page.tsx` (server component, `force-dynamic`). ✅ FIXED (2026-08-04): the page no longer reads the console's in-process store directly — it calls `listQuarantineEntries()` from `lib/quarantine-client.ts`, which reviews the **webmail-owned durable quarantine over its secret-gated `/api/quarantine` API** (base derived from `WEBMAIL_INTERNAL_URL` or `WEBMAIL_INBOUND_URL`, auth `INBOUND_SECRET`). With no URL/secret configured (local dev), it falls back to the in-process demo store (`ensureSecuritySeeded()` runs only then). Rows now show subject / from / to alongside messageId, and the description states whether release re-delivers (webmail source) or is state-only (local demo).
- **Actions client** — `components/quarantine-actions.tsx`: for non-pending entries renders "Reviewed" with no buttons; for `pending_review`, Release + Deny buttons in a `useTransition` calling the server actions, announcing the outcome in a `role="status"` live region (now **visible** on outcome, destructive-styled on failure) and `router.refresh()`. Release messaging reflects actual re-delivery: "delivered to N recipient(s)" vs "no retained content to re-deliver" (legacy entries).
- **Server actions** — `lib/security-actions.ts`: `releaseQuarantine`/`denyQuarantine` resolve the actor from the session (`getActor()`; a missing actor now returns `{ok:false, error:'not signed in'}` rather than a silent no-op), call `reviewQuarantineEntry('release'|'deny', id, actor.email, note)` from `quarantine-client.ts` and return its `ReviewResult` to the UI, then `revalidatePath('/quarantine')`. Authorization is enforced by the owning service's roster (webmail-side), not here. ✅ FIXED (2026-08-04): the actions used to pass `actor.userId` against an email-keyed roster, so `assertReviewer` threw `PermissionDeniedError` for every real admin — `InboundDeps` gained an optional `rosterProvider` (dynamic roster wins over the static one; tests "dynamic reviewer roster"), reviewers are derived from ACTIVE `super_admin`/`delegated_admin` emails, and the actions pass `actor.email`.
- **Sandboxed preview** — `components/quarantine-preview.tsx` (UI-RISK-13): read-only preview through `sanitizeEmailHtml` (:31), lock-icon caption "Links and scripts are disabled" (:46–49), and **separately-confirmed** Release vs Deny via a `role="alertdialog"` confirmation step (:67–96) so Deny can never be mistaken for Release. (Currently exercised by tests; the quarantine page table does not yet embed it.)
- **Nav** — `components/admin-nav.tsx:26` (`/quarantine`, ShieldAlert icon).

### 6.2 Deployed inbound daemon flow (production)

```
Internet MTA ──:25──▶ inbound container (deploy/docker/Dockerfile.daemon)
                        └─ tsx services/inbound-security/src/daemon.ts
                             SMTP accept → mailparser
                             → authenticate = createVerifierAuthenticate(AuthVerifier(NodeDns))
                               (real SPF/DKIM/DMARC over live DNS; 5 s budget;
                                failure/timeout degrades to all-'none' → banner)
                             → InboundSecurityService.process()
                             → disposition ∈ {deliver, banner}?
                                  yes → POST http://webmail:3000/api/inbound
                                        headers: x-inbound-secret: $INBOUND_SECRET
                             → disposition = quarantine?
                                  forwardQuarantined → POST same endpoint with
                                  disposition:'quarantine' + reasons (durable retention)
                             → spam/reject → withhold (log line only; reject is final)
                             any error → SMTP 451 → sender retries
webmail /api/inbound (apps/webmail/app/api/inbound/route.ts)
  • 401 unless x-inbound-secret === process.env.INBOUND_SECRET
  • validate payload, decode base64 attachments, 30 MiB cap → 413/400 (BOTH paths)
  • disposition:'quarantine' → retain envelope VERBATIM as a blob under
    /data/quarantine/content + recordQuarantine entry (from/to/subject/contentRef);
    NOT filed into any mailbox now — review via /api/quarantine
  • else: recipients filtered to provisioned ACTIVE users (identity directory)
  • per recipient: mailboxFor(rcpt).service.receive({...}) via lib/inbound-filing.ts
    — MailboxService.receive at services/mailbox/src/application/mailbox-service.ts:105
  • returns { delivered, dropped }; drops are logged as mail destruction
    and the daemon re-logs them container-side
```

- **Image** — `deploy/docker/Dockerfile.daemon`: node 20-alpine, `pnpm install --frozen-lockfile`, `ENV INBOUND_PORT=25`, `EXPOSE 25`, `CMD pnpm exec tsx services/inbound-security/src/daemon.ts` (:17–20). Binds :25 as root in-container ("no host setcap needed", :3–4). `MEDIASOUP_WORKER_BIN=/bin/true` skips the unrelated huddle-sfu native build on musl (:13).
- **Compose** — `deploy/compose/docker-compose.prod.yml:88–100`: service `inbound`, image `mailbox-inbound`, `INBOUND_PORT=25`, `INBOUND_SECRET` required from `.env` (:95), `WEBMAIL_INBOUND_URL=http://webmail:3000/api/inbound` (:96), host port mapping `'25:25'` (:98), `depends_on: webmail`. The same `INBOUND_SECRET` reaches webmail/admin via the `x-app-env` anchor (:26), and the admin container reuses `WEBMAIL_INBOUND_URL` to deliver welcome emails (:80–82) — webmail stays the sole mailbox writer.

### 6.3 Two disjoint service instances — ✅ FIXED (2026-08-04)

Historically the **daemon's** `InboundSecurityService` and the **admin console's** were separate processes with separate in-memory stores — mail quarantined by the deployed daemon was *not* what the admin console's quarantine page listed. This is resolved by moving the operational quarantine to a third place both can reach: **webmail owns the durable store** (it is the sole mailbox writer, so a release can genuinely re-deliver). The daemon forwards held mail to webmail's `/api/inbound` (`disposition:'quarantine'`); the admin console reviews **over HTTP** via webmail's secret-gated `/api/quarantine` (`apps/admin-console/lib/quarantine-client.ts`). The daemon-local and console-local in-memory stores still exist but are now demo/fallback surfaces only — the console's is used only when no webmail URL/secret is configured (local dev).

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
`apps/admin-console/test/quarantine-actions.test.tsx`: reviewed entries show no buttons; pending entries expose Release/Deny with a polite live region; release announces the **actual delivery outcome** ("delivered to N recipient(s)"); a refusal renders as a visible error instead of claiming success; axe-clean. `test/admin-surfaces.test.tsx` exercises `QuarantinePreview`. ✅ FIXED (2026-08-04): new suites covering the end-to-end retention flow — `apps/admin-console/test/quarantine-client.test.ts` (source resolution webmail-vs-local, base derived from `WEBMAIL_INBOUND_URL`, list/review over HTTP, plain-text 403 and JSON 502 error surfacing, local fallback) and `apps/webmail/test/quarantine-route.test.ts` (`/api/inbound` retains entry + content blob and files nothing; malformed base64 still rejected; `/api/quarantine` secret gate, ISO listing without `contentRef`, **release by a rostered admin re-delivers**, non-rostered 403 leaves the entry pending, deny delivers nothing, **failed re-delivery reverts to pending**, 404/409 mapping).

---

## 8. Risks / gaps

1. **Daemon hardcodes all-pass authentication (the big one).** ✅ FIXED (2026-08-04): `daemon.ts` now injects `createVerifierAuthenticate(new AuthVerifier(new NodeDns()))` — real SPF/DKIM/DMARC over live DNS from `@email-platform/auth-email` (public-barrel import; new `NodeDns` adapter). The bridge (`src/adapters/inbound/verifier-auth.ts`) maps `neutral`/`temperror`/`permerror` → `none`, runs under a 5 s timeout, and **any failure degrades to all-`none`** (delivered with a banner) — never a fabricated pass or fail. The auth stage's DMARC quarantine / spoof spam-marking / unauthenticated banner now fire in production. Residual v1 limits (inherited from auth-email, see its §8): SPF is the IPv4 subset (a/mx/ptr skipped) and DKIM canonicalization is simplified, so DMARC quarantine effectively gates on SPF alignment — which is exactly the forged-From case.
2. **BEC engine not wired into `process()`.** `evaluateBec` (bec.ts:52) is tested and complete but nothing outside tests calls it; `InboundMessage` doesn't even carry display name/reply-to, so integration requires adapter-level scoring. SYS-INB-008's *engine* exists; its *enforcement* does not.
3. **SLA/efficacy modules not wired either.** `withinLatencyBudget`, `sandboxEnabledForOu` (per-OU rollout), and `evaluateEfficacy` (sla.ts) have no production caller — no measurement pipeline feeds `ThreatSample`s, and `PipelineConfig.sandboxEnabled` is global, ignoring the OU-staged rollout the SLA module models.
4. **`spamScore` string round-trip.** `runPipeline` re-derives the numeric score by parsing `stages[1].reason.split('=')[1]` (pipeline.ts:144) — brittle coupling to the reason format at :97 and to spam being index 1. A stage reorder or reason rewording silently yields `NaN`/0.
5. **Nothing durable.** ✅ PARTLY FIXED (2026-08-04): the review queue is now durable — quarantine entries + disposition log persist in webmail's `FileInboundStore` under `/data/quarantine` (with content blobs), surviving restarts (§5). Still open: the **daemon's own** disposition log, journal capture, and audit log remain in process memory, and the capturing journal never actually reaches compliance-archival in any composition today.
6. **Quarantine holds metadata only.** ✅ FIXED (2026-08-04): `ingestRaw` forwards the full envelope (content + attachments + reasons) via `forwardQuarantined` → webmail retains it verbatim as a blob (`contentRef`) → release re-delivers through the same `fileInboundMessage` path live delivery uses, and a failed re-delivery **reverts the entry to pending** so it can be retried. Legacy metadata-only entries (pre-retention) still release as a state transition only. Rejects remain final and are never retained.
7. **Daemon roster is empty.** ✅ FIXED (2026-08-04) — by making it irrelevant: review no longer happens against the daemon's service instance. The webmail-owned quarantine's roster is a `rosterProvider` over the live directory (ACTIVE `super_admin`/`delegated_admin` emails), enforced by webmail's `/api/quarantine`.
8. **Naive spam/content matching.** Substring matching over subject+body means `SPAM_TERMS`/`contentRules` hit inside HTML markup, quoted text, and URLs; raw-IP regex misses IPv6 and obfuscated forms. Fine for the current profile, not an efficacy-bar engine (SYS-NFR-017 is aspirational until #3 closes).
9. **Silent no-op on missing actor.** ✅ FIXED (2026-08-04): `security-actions.ts` now returns `{ok:false, error:'not signed in'}` when `getActor()` is null, and `quarantine-actions.tsx` renders failures as a visible destructive-styled status instead of a success-shaped refresh.
10. **`viewForInvestigation` audits but does not gate.** It records the justification (SYS-INB-009) yet returns nothing and protects nothing — any content-view code path could skip calling it; there's no enforcement that viewing goes through the audit.
