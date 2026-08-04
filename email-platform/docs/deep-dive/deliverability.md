# deliverability — Deep Dive

> Outbound-mail health enforcement: per-stream telemetry views with a hard spam-rate compliance gate, automatic bounce/complaint suppression, RFC 8058 one-click unsubscribe, DNSBL blocklist monitoring, and real rolling-24h send-limit enforcement. Implements **CAP-DEL** (Doc-1 §4.9), acceptance criteria **SYS-DEL-001…008**, plus **SYS-NFR-001/002** (per-user send limits, bulk relay cap). No formal `ports/` directory — its two I/O seams (`Clock`, `BlocklistMonitor`) are declared inline in the application file.

Package: `@email-platform/deliverability` (`services/deliverability/package.json:2`). Dependencies: `@email-platform/contracts`, `@email-platform/domain-core` (for `ValidationError`), `@email-platform/testkit` (FakeClock in tests).

---

## 1. Source map

```
services/deliverability/
├── src/
│   ├── domain/
│   │   ├── telemetry.ts    (65 lines)  rates, compliance, release gate
│   │   ├── suppression.ts  (38 lines)  SuppressionList
│   │   ├── unsubscribe.ts  (29 lines)  RFC 8058 headers + POST validation
│   │   └── send-limits.ts (139 lines)  SendLimiter rolling windows
│   ├── application/
│   │   └── deliverability-service.ts (84 lines)  DeliverabilityService facade
│   └── index.ts            (33 lines)  barrel + default adapters + factory
└── tests/unit/
    ├── deliverability.test.ts (62 lines)
    └── send-limits.test.ts    (65 lines)
```

### `src/domain/telemetry.ts` — SYS-DEL-001/002/003

| Symbol | Lines | Account |
| --- | --- | --- |
| `SPAM_RATE_HARD_LIMIT` | `telemetry.ts:8` | `0.003` (0.30%) — the Gmail/Yahoo bulk-sender hard threshold. |
| `SPAM_RATE_TARGET` | `telemetry.ts:9` | `0.001` (0.10%) — the "keep it here" target. **Both constants are re-declared independently in reputation** (`services/reputation/src/domain/monitoring.ts:6-7`) — see §8. |
| `StreamMetrics` | `telemetry.ts:11-20` | Raw per-stream counters: `stream`, `sent`, `delivered`, `bounced`, `complaints`, `dkimPass`, `spfPass`, `dmarcPass`. |
| `DeliverabilityView` | `telemetry.ts:22-31` | Derived rates + booleans: `spamRate`, `bounceRate`, `deliveryRate`, `authPassRate`, `spamWithinTarget`, `spamWithinLimit`, `compliancePass`. |
| `ratio` | `telemetry.ts:33` | `n/d` with `d===0 → 0` — all rates are 0 (not NaN) for an idle stream. Consequence: an idle stream has `authPassRate = 0` and would *fail* compliance if ingested with zero counters. |
| `computeView` | `telemetry.ts:35-56` | Pure computation — algorithm in §3. |
| `isReleaseBlocked` | `telemetry.ts:59-65` | SYS-DEL-002: any view with `compliancePass === false` blocks release; returns `{ blocked, failing: string[] }` of stream names. |

### `src/domain/suppression.ts` — SYS-DEL-004

| Symbol | Lines | Account |
| --- | --- | --- |
| `SuppressReason` | `suppression.ts:6` | `'hard_bounce' \| 'complaint' \| 'unsubscribe' \| 'manual'`. |
| `SuppressionEntry` | `suppression.ts:8-12` | `{ address, reason, at }` — `address` keeps original casing, the Map key is lowercased. |
| `SuppressionList` | `suppression.ts:14-38` | Class over `private entries = new Map<string, SuppressionEntry>()` (`:15`). |
| `add` | `suppression.ts:17-20` | Lowercases the key; **inserts only if absent** (`if (!this.entries.has(key))`, `:19`) — idempotent, and therefore **first reason wins**: a later `complaint` never overwrites an earlier `hard_bounce` (or vice versa). There is no update or remove API at all — suppression is permanent for the life of the instance. |
| `isSuppressed` / `reasonFor` | `suppression.ts:22-28` | Case-insensitive membership / reason lookup. |
| `filterSendable` | `suppression.ts:31-33` | `recipients.filter(r => !isSuppressed(r))` — the send-path integration point. |
| `all` | `suppression.ts:35-37` | Snapshot array of entries (used by the admin UI count, §6). |

### `src/domain/unsubscribe.ts` — SYS-DEL-007

| Symbol | Lines | Account |
| --- | --- | --- |
| `UnsubscribeHeaders` | `unsubscribe.ts:6-9` | The two RFC 8058 headers as a typed record. |
| `buildUnsubscribeHeaders` | `unsubscribe.ts:12-24` | Throws `ValidationError` (from `@email-platform/domain-core`, `unsubscribe.ts:4`) unless the URL matches `/^https:\/\//` (`:16-18`) — one-click endpoints must be HTTPS. `List-Unsubscribe` is `<mailto>, <url>` when a mailto is supplied, else just `<url>` (`:19`); `List-Unsubscribe-Post` is the literal `List-Unsubscribe=One-Click` (`:22`). |
| `isValidOneClickPost` | `unsubscribe.ts:27-29` | The inbound POST body must be exactly `List-Unsubscribe=One-Click` after trim — nothing else (no form-encoding tolerance beyond that). |

### `src/domain/send-limits.ts` — SYS-NFR-001/002

Header comment (`send-limits.ts:1-8`): "Real enforcement (not just documented defaults): a rolling-24h window per mailbox plus recipients-per-message, external-recipient, and per-channel caps. Aliases, delegated sends, and the vacation responder all count toward the *owning* mailbox's limit. Bulk/app relay has its own separate cap counted independently."

| Symbol | Lines | Account |
| --- | --- | --- |
| `SendChannel` | `send-limits.ts:10` | `'webmail' \| 'api' \| 'smtp'`. |
| `SendLimits` | `send-limits.ts:12-17` | Four knobs: `rolling24hMax`, `recipientsPerMessageMax`, `externalRecipientsPer24hMax`, `perChannelPer24hMax` record. |
| `DEFAULT_SEND_LIMITS` | `send-limits.ts:23-28` | 2000 rolling / 500 per-message / 3000 external / per-channel `{webmail:2000, api:5000, smtp:2000}`. |
| `DEFAULT_BULK_LIMITS` | `send-limits.ts:30` | `bulkPer24hMax: 50000`. |
| `SendAttempt` | `send-limits.ts:32-41` | `mailboxId` ("the mailbox the send is *charged* to — alias/delegate/vacation → the owning mailbox", `:33`), `channel`, `totalRecipients`, `externalRecipients`, `at` (epoch ms), optional `bulk` flag. |
| `LimitDecision` | `send-limits.ts:43-46` | `{ allowed, reason? }` with human-readable denial reasons. |
| `Charge` (private) | `send-limits.ts:48-53` | What gets recorded per allowed send: `{ at, recipients, external, channel }`. |
| `SendLimiter` | `send-limits.ts:57-139` | The stateful limiter: `perMailbox: Map<string, Charge[]>` (`:58`) + `bulk: {at, recipients}[]` (`:59`); constructor takes both limit sets with defaults (`:61-64`). |
| `prune` | `send-limits.ts:66-68` | `while (list.length && now - list[0].at >= DAY_MS) list.shift()` — drops charges older than 24h from the head. **Assumes the list is time-ordered**, i.e. `at` values are appended monotonically; an out-of-order `at` in the past would be pruned late or shield newer entries. |
| `sum` | `send-limits.ts:70-72` | Generic reducer. |
| `check` | `send-limits.ts:74-113` | Pure-ish decision (it prunes as a side effect); algorithm in §3. |
| `consume` | `send-limits.ts:116-132` | Atomic check-then-record; algorithm in §3. |
| `remaining` | `send-limits.ts:134-138` | Prunes then returns `max(0, rolling24hMax - Σ recipients)` for a mailbox. |

### `src/application/deliverability-service.ts` — the facade

| Symbol | Lines | Account |
| --- | --- | --- |
| `Clock` | `deliverability-service.ts:10-12` | Inline interface `{ now(): Date }` — this service's substitute for a ports directory. |
| `BlocklistMonitor` | `deliverability-service.ts:14-17` | Inline interface `{ listings(): Promise<{entity, blocklist}[]> }` — SYS-DEL-006 seam. |
| `DeliverabilityDeps` | `deliverability-service.ts:19-22` | `{ clock, blocklist }`. |
| `DeliverabilityService` | `deliverability-service.ts:24-84` | Holds `readonly suppression = new SuppressionList()` (`:25` — publicly reachable, the admin UI reads it directly) and `private metrics = new Map<string, StreamMetrics>()` (`:26`). Methods in §3. Note: **`SendLimiter` is not a member** — send limits are exported domain machinery, not wired into this facade. |

### `src/index.ts` — barrel + default adapters

Re-exports all domain modules + the service (`index.ts:1-5`). Two private default adapters: `SystemClock` (`index.ts:14-18`, `new Date()`) and `EmptyBlocklist` (`index.ts:20-24`, always `[]`). `createDeliverability(overrides = {})` (`index.ts:26-33`) merges overrides over the defaults — tests inject `FakeClock`, production would inject a real DNSBL prober.

---

## 2. Domain model

### Telemetry

| Field | Formula / meaning | Invariant |
| --- | --- | --- |
| `spamRate` | `complaints / delivered` (`telemetry.ts:36`) | denominator is *delivered*, not sent |
| `bounceRate` | `bounced / sent` (`:37`) | |
| `deliveryRate` | `delivered / sent` (`:38`) | |
| `authPassRate` | `dmarcPass / delivered` (`:39`) | DKIM/SPF pass counters are carried in `StreamMetrics` but **unused** by any view math |
| `spamWithinLimit` | `spamRate < 0.003` (`:41`) | strict `<` — exactly 0.30% is *over* the limit |
| `spamWithinTarget` | `spamRate < 0.001` (`:42`) | |
| `compliancePass` | `spamWithinLimit && authPassRate >= 0.95 && bounceRate < 0.05` (`:44`) | the three-way SYS-DEL-002 gate |

### Suppression

| Field | Meaning | Invariant |
| --- | --- | --- |
| Map key | lowercased address | case-insensitive identity (`suppression.ts:18,23,27`) |
| `reason` | first reason recorded | **first-wins, immutable** (`suppression.ts:19`); no removal API |
| `at` | clock time of first add | from the injected `Clock` via the service |

### Send limits

| Field | Default | Enforced at |
| --- | --- | --- |
| `recipientsPerMessageMax` | 500 | `check` first — **before** the bulk branch (`send-limits.ts:75-80`), so bulk sends are also capped at 500 recipients/message |
| `rolling24hMax` | 2000 | per-mailbox recipient total across all channels (`:94-97`) |
| `externalRecipientsPer24hMax` | 3000 | per-mailbox external-recipient total (`:99-102`) |
| `perChannelPer24hMax` | webmail 2000 / api 5000 / smtp 2000 | per-mailbox, per-channel (`:104-110`) |
| `bulkPer24hMax` | 50000 | global bulk pool, **bypasses all per-mailbox checks** (`:82-89`) |

Invariants: the window is truly rolling (prune-by-timestamp, `send-limits.ts:66-68`), charges only recorded on allow (`:116-132`), bulk and per-mailbox pools never interact (verified by `send-limits.test.ts:56-64`).

### Unsubscribe

| Field | Value | Invariant |
| --- | --- | --- |
| `List-Unsubscribe` | `<mailto?>, <https-url>` | URL must be HTTPS or `ValidationError` (`unsubscribe.ts:16-18`) |
| `List-Unsubscribe-Post` | `List-Unsubscribe=One-Click` | exact literal both ways (build `:22`, validate `:28`) |

---

## 3. Application logic

### `computeView(m)` — `telemetry.ts:35-56`

Four `ratio` computations (zero-denominator → 0), two threshold booleans (strict `<` against 0.003 / 0.001), then the compliance conjunction: spam under the hard limit AND `authPassRate >= 0.95` AND `bounceRate < 0.05`. Everything else in the view is presentation data. `isReleaseBlocked(views)` (`telemetry.ts:59-65`) folds views into the release gate: `blocked = any failing`, plus the failing stream names for the UI badge.

### `SendLimiter.check(attempt)` — `send-limits.ts:74-113`

Order of evaluation (first failure wins, each with a distinct `reason` string):

1. **Per-message recipient cap** (`:75-80`): `totalRecipients > recipientsPerMessageMax` → deny. Runs before the bulk branch, so the 500/message cap applies to bulk too.
2. **Bulk branch** (`:82-89`): if `attempt.bulk`, prune the global bulk list against `attempt.at`, sum recipients, deny if `used + total > bulkPer24hMax`, else allow — *skipping every per-mailbox check* (`remaining` is untouched by bulk sends, proven at `send-limits.test.ts:59-61`).
3. **Rolling 24h per-mailbox** (`:91-97`): fetch the mailbox's charge list, prune, deny if `Σ recipients + total > rolling24hMax`.
4. **External-recipient cap** (`:99-102`): deny if `Σ external + attempt.externalRecipients > externalRecipientsPer24hMax`.
5. **Per-channel cap** (`:104-110`): sum only charges with the same channel, deny if over that channel's cap.
6. Allow (`:112`).

Note `check` mutates via `prune` (shifts stale entries) but records nothing; a denied attempt costs nothing.

### `SendLimiter.consume(attempt)` — `send-limits.ts:116-132`

"Atomically check and, if allowed, record the charge" (`:115`) — atomic in the single-threaded JS sense: `check` then push either into `bulk` (`{at, recipients}`) or into the mailbox's charge list (`{at, recipients, external, channel}`), creating the list on first use (`:122-129`). No await between check and record, so no interleaving hazard in-process; across processes there is no story (see §5/§8).

### `SendLimiter.remaining(mailboxId, now)` — `send-limits.ts:134-138`

Prune + `rolling24hMax - Σ recipients`, floored at 0. Only the rolling cap is reported — external/channel headroom has no query API.

### `DeliverabilityService` methods — `deliverability-service.ts:24-84`

| Method | Lines | Behaviour |
| --- | --- | --- |
| `ingest(metrics)` | `:31-33` | SYS-DEL-001 — `metrics.set(stream, metrics)`: **last write per stream wins**; ingest is snapshot-replacement, not accumulation. |
| `views()` | `:35-37` | Map values → `computeView` each. |
| `releaseStatus()` | `:40-42` | SYS-DEL-002 — `isReleaseBlocked(views())`. |
| `spamRate(stream)` | `:45-48` | SYS-DEL-003 — single stream's spam rate; unknown stream → 0. |
| `suppress(address, reason)` | `:51-53` | SYS-DEL-004 manual/explicit suppression stamped with `deps.clock.now()`. |
| `processFeedback(events)` | `:56-63` | Batch bounce/complaint ingestion: every event is `suppression.add`-ed with its type as the reason; **returns the number of events processed** (`suppressed += 1` per event, `:60`) — not the number of *new* suppressions, since `add` may be a no-op for duplicates. |
| `sendableRecipients(recipients)` | `:65-67` | Delegates to `filterSendable`. |
| `blocklistListings()` | `:70-72` | SYS-DEL-006 — pass-through to the injected `BlocklistMonitor.listings()`; the service adds nothing (no caching, no alerting). |
| `unsubscribeHeaders(url, mailto?)` | `:75-77` | SYS-DEL-007 — delegates to `buildUnsubscribeHeaders` (HTTPS check included). |
| `handleOneClick(address, body)` | `:79-83` | Validates the POST body via `isValidOneClickPost`; on success suppresses the address with reason `'unsubscribe'` and returns true; invalid body → false with no side effect. |

---

## 4. Ports & adapters

**No `ports/` or `adapters/` directories** (unlike auth-email; the README's hexagon boilerplate at `services/deliverability/README.md` describes the platform convention, not this service's actual tree). The seams are *inline interfaces* in the application file:

- `Clock` (`deliverability-service.ts:10-12`) — default `SystemClock` in `index.ts:14-18`; tests inject `FakeClock` from `@email-platform/testkit` (`tests/unit/deliverability.test.ts:2,5`).
- `BlocklistMonitor` (`deliverability-service.ts:14-17`) — default `EmptyBlocklist` (`index.ts:20-24`) that always returns `[]`, i.e. **blocklist monitoring is a stub until a real DNSBL prober is injected**.

`createDeliverability(overrides)` (`index.ts:26-33`) is the composition point. The domain layer (`telemetry`, `suppression`, `unsubscribe`, `send-limits`) is pure or self-contained state — no I/O anywhere; `SendLimiter` takes time as an explicit `at` argument rather than using the `Clock`, keeping it deterministic without injection.

---

## 5. Persistence ("DB") schema

**No database, no file store — all state is in-memory inside service/class instances and is lost on process restart.**

| State | Where | Shape |
| --- | --- | --- |
| Per-stream metrics | `DeliverabilityService.metrics` (`deliverability-service.ts:26`) | `Map<stream, StreamMetrics>` — latest snapshot per stream |
| Suppression list | `DeliverabilityService.suppression` → `SuppressionList.entries` (`suppression.ts:15`) | `Map<lowercased-address, {address, reason, at}>` |
| Send charges | `SendLimiter.perMailbox` (`send-limits.ts:58`) | `Map<mailboxId, Charge[]>`, time-ordered |
| Bulk charges | `SendLimiter.bulk` (`send-limits.ts:59`) | `{at, recipients}[]` |

In the admin console the instance survives dev-HMR only because the whole platform is pinned to `globalThis` (`apps/admin-console/lib/platform.ts:54,112-113`) and re-seeded on first touch (`ensureSecuritySeeded`, `platform.ts:116-161`).

**What a durable adapter would need:**
1. **Suppression** is the critical one — losing it on restart means re-mailing hard-bounced/complaining/unsubscribed addresses, which is both a deliverability and a compliance failure (one-click unsubscribes are legally sticky). Needs an upsert-if-absent keyed store (address → reason, at) preserving the first-reason-wins semantic, or an explicit precedence rule (see §8).
2. **Send charges** need a shared store (or at least sticky routing) the moment more than one process sends; per-process `SendLimiter` instances each grant the full quota. A durable design would be a time-bucketed counter table or a sorted-set per mailbox with periodic trimming, preserving the "charges only on allow" atomicity (transaction or Lua-style check-and-increment).
3. **Telemetry** is least urgent (re-ingestable from the upstream feed), but a durable version should store time-series rows, not last-snapshot-wins Maps, so `views()` can window properly.
4. **Blocklist listings** would come from the injected monitor's own polling/persistence; the service keeps none.

---

## 6. UI flow

All UI consumption is in the **admin console**; webmail imports nothing from this service (repo-wide grep for `@email-platform/deliverability` matches only `apps/admin-console/lib/platform.ts:25`).

- **Composition**: `createDeliverability()` with all-default adapters at `apps/admin-console/lib/platform.ts:99`, held on the `Platform` object (`platform.ts:46`).
- **Seeding**: `ensureSecuritySeeded` ingests two streams (`platform.ts:139-158`): `transactional` (12000 sent / 11940 delivered / 6 complaints → spamRate ≈ 0.05%, compliant) and `bulk` (50000 / 49000 / 180 complaints → spamRate ≈ 0.367% > 0.30%, **fails compliance**, so the seeded console shows a blocked release).
- **Deliverability page** (`apps/admin-console/app/(admin)/deliverability/page.tsx`): server component (`force-dynamic`, `:13`) that reads four things — `platform.deliverability.views()` (`:19`), `platform.deliverability.releaseStatus()` (`:20`) rendered as the destructive "Release blocked: <streams>" badge in the page header (`:24-28`), `platform.reputation.sendingStatus()` and `platform.reputation.posture()` (`:21-22`) for the first two stat cards, and `platform.deliverability.suppression.all().length` (`:72-74`) for the suppression-count card. The per-stream table (`:79-157`) renders delivery %, spam rate with a three-state badge (`on target` / `within limit` / `over limit`, `:129-143` — driven by `spamWithinTarget`/`spamWithinLimit`), auth pass %, and a compliance pass/fail badge.
- **Nav**: "Deliverability" entry at `apps/admin-console/components/admin-nav.tsx:27`.
- **`DeliverabilityPanel`** (`apps/admin-console/components/deliverability-panel.tsx`): a second, presentational deliverability table (Doc-2 UI-RISK-12/15 — "no fabricated reputation score, no colour-only signalling", `:12-15`). It takes `StreamRow[]` props and **re-computes spam rate with its own math**: `complaints / (delivered + bounced) * 100` against a hard-coded `0.3` (`:55-56`) — a third copy of the threshold with a *different denominator* than `computeView` (see §8). Currently rendered only by the unit test (`apps/admin-console/test/admin-surfaces.test.tsx:9-37`); no page imports it.
- **Not surfaced anywhere**: `SendLimiter` (no UI, and no send path calls it — webmail's outbound goes through the mailbox service without consulting deliverability), `unsubscribeHeaders`/`handleOneClick` (no route handler exists for one-click POSTs), `blocklistListings` (stub adapter, no page).

---

## 7. Tests & enforced invariants

### `tests/unit/deliverability.test.ts` (FakeClock pinned to 2026-01-01, `:5`)

| Test | Lines | Invariant enforced |
| --- | --- | --- |
| telemetry views + release gate | `:8-36` | healthy stream (0 complaints/990 delivered) → `compliancePass` and `spamWithinTarget`; a stream at 0.8% spam blocks release and is named in `failing` |
| auto-suppression | `:40-48` | `processFeedback` with a hard bounce + complaint → both filtered out by `sendableRecipients`, third address passes |
| one-click unsubscribe | `:52-61` | headers carry the exact `List-Unsubscribe=One-Click` POST value; `http://` URL throws; valid POST suppresses the address; garbage body returns false |

### `tests/unit/send-limits.test.ts`

| Test | Lines | Invariant enforced |
| --- | --- | --- |
| per-message cap | `:14-19` | 501 recipients denied with a `/recipients/i` reason |
| rolling window | `:21-29` | cap 10: ten singles allowed, 11th denied, and **capacity returns after 24h + 1ms** (the prune boundary `now - at >= DAY_MS`, `send-limits.ts:67`) |
| owner charging | `:31-36` | three sends via smtp/api/webmail all charge the same `mailboxId`; cap 2 denies the third — encodes "aliases/delegated/vacation charge the owning mailbox" |
| external cap | `:38-46` | independent denial with `/external/i` reason once the external pool is exhausted |
| `remaining` | `:48-52` | 100 − 30 = 70 |
| bulk separation | `:56-64` | 100-recipient bulk send allowed despite `rolling24hMax: 1`; per-mailbox `remaining` untouched (still 1); next bulk send over `bulkPer24hMax: 100` denied |

### Admin-console coverage touching this capability

`apps/admin-console/test/admin-surfaces.test.tsx:9-37` — `DeliverabilityPanel` renders a real `<table>`, shows the breach *in text* ("over 0.3% threshold"), the "no single reputation score" disclaimer, the data-freshness note, and passes axe a11y checks.

**Not tested**: per-channel cap denial, `check` vs `consume` non-recording on denial, suppression first-reason-wins (asserted nowhere!), `spamRate()` for unknown streams, `blocklistListings` pass-through, `ingest` snapshot-replacement semantics, prune behaviour with out-of-order `at`.

---

## 8. Risks / gaps

1. **Suppression first-reason-wins** (`suppression.ts:19`): `add` is insert-if-absent, so an address that unsubscribes and *then* hard-bounces keeps reason `unsubscribe` forever. The reason taxonomy has an implicit severity order (hard_bounce/complaint are deliverability-critical; unsubscribe is compliance-critical) but the code has no precedence logic, no way to upgrade a reason, and no removal/re-permit API (a manually-suppressed address can never be unsuppressed). Untested, undocumented at call sites.
2. **Duplicated 0.30% / 0.10% thresholds**: `SPAM_RATE_HARD_LIMIT`/`SPAM_RATE_TARGET` here (`telemetry.ts:8-9`) vs `COMPLAINT_HARD_LIMIT`/`COMPLAINT_TARGET` in reputation (`services/reputation/src/domain/monitoring.ts:6-7`) — same numbers, independent constants, and a **third hard-coded copy** in the admin UI (`deliverability-panel.tsx:56`, threshold `0.3` with a `complaints/(delivered+bounced)` denominator that differs from `computeView`'s `complaints/delivered`). Nothing shared via `packages/contracts` or `domain-core`; a policy change (e.g., a provider moving the bulk-sender threshold) must be edited in three places and can silently drift.
3. **All state is volatile** (§5): a restart empties the suppression list — the platform can legally re-mail unsubscribed users after any deploy. This is the single most production-blocking gap in the service.
4. **SendLimiter is enforced nowhere**: exported and well-tested, but no send path constructs one (repo-wide, only the tests do). SYS-NFR-001/002 are currently *implemented* but not *applied*. It is also single-process by design — two app instances double every quota — and `prune` assumes monotonic `at` (`send-limits.ts:66-68`); a clock skew or backfilled attempt breaks the window silently.
5. **Blocklist monitoring is a stub** (`index.ts:20-24`): SYS-DEL-006 has an interface and a pass-through method but no real DNSBL prober, no schedule, no alerting.
6. **`ingest` is last-write-wins per stream** (`deliverability-service.ts:32`): no time-series, no windowing; whoever feeds metrics must pre-aggregate the correct 24h/7d window or the compliance gate evaluates whatever snapshot arrived last. `authPassRate` uses only `dmarcPass` — `dkimPass`/`spfPass` are collected but dead (`telemetry.ts:39,17-18`).
7. **Idle-stream compliance quirk**: `ratio`'s 0-for-0 (`telemetry.ts:33`) means a stream ingested with all-zero counters has `authPassRate 0` → `compliancePass false` → **release blocked by a stream that sent nothing**.
8. **One-click unsubscribe has no HTTP surface**: `handleOneClick` exists, but no route in either app accepts the RFC 8058 POST, and outbound composition doesn't call `unsubscribeHeaders` — promotional streams currently ship without the headers the seeded `bulk` stream would need.
9. **`processFeedback` return value is misleading** (`deliverability-service.ts:56-63`): it counts events, not new suppressions; callers logging "N suppressed" will overreport on duplicate feedback.
