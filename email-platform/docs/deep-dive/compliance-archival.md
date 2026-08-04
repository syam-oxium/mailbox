# compliance-archival — Deep Dive

> The record-keeping backbone: complete-capture journaling of every message, per-data-class retention with longest-rule-wins purge, legal holds that always beat retention, eDiscovery search/export, compliance footers, and point-in-time backup/restore planning. Implements **CAP-CMP** (spec §4.6), acceptance criteria **SYS-CMP-001…006**, plus **SYS-NFR-011** (backup/restore RPO/RTO). A library service (no daemon); consumed in-process by the admin console and designed as the far side of inbound-security's `JournalPort` seam. Architecture: **SYS-ARCH-002** (contracts-only, no shared DB), **SYS-ARCH-003 / SYS-ENG-001** (hexagonal, dependency-cruiser-enforced).

All paths relative to `services/compliance-archival/` unless absolute.

---

## 1. Source map

Nine source files + two test files. Five pure domain modules, one application service, one port file, one in-memory adapter set, one factory barrel.

### 1.1 `src/domain/retention.ts` (63 lines) — SYS-CMP-002

| Lines | Content |
| --- | --- |
| 1–6 | Header: retention rules per data class; **"when multiple rules match a record, the longest applicable retention wins (records are kept until every obligation is satisfied)."** |
| 8 | `DataClass = 'default' \| 'financial' \| 'hr' \| 'legal' \| 'pii'`. |
| 10–16 | `RetentionRule { id, dataClass, retentionDays, indefinite? }` — `indefinite: true` means "may never be auto-purged while the rule applies". |
| 18–21 | `RetainedRecord { dataClasses[], journaledAt }` — the minimal retention-relevant projection of a journal record. |
| 23 | `DAY_MS = 24 * 60 * 60 * 1000`. |
| 25–30 | `RetentionVerdict { expiresAt: Date \| null /* null = keep indefinitely */, governingRuleId: string \| null }`. |
| 32–56 | **`effectiveRetention(record, rules)`** — applicability: a rule applies when the record carries its dataClass **or the rule's class is `'default'`** (:37–39, so a default rule applies to *every* record). No applicable rules → `{ expiresAt: null, governingRuleId: null }` — i.e. **no rules = keep forever, not purge** (:40–42). Any applicable `indefinite` rule short-circuits to never-expiring, credited to the first such rule (:44–47). Otherwise linear max over `retentionDays` (:49–50), expiry = `journaledAt + longest.retentionDays * DAY_MS` (:52–55). |
| 58–63 | **`isPurgeable(record, rules, now)`** — false when `expiresAt` is null; else `now >= expiresAt` (inclusive boundary, :62). |

### 1.2 `src/domain/journal.ts` (43 lines) — SYS-CMP-003

| Lines | Content |
| --- | --- |
| 1–7 | Header: "Every message (inbound and outbound) is captured immutably at the time it is processed, independent of user actions (a later delete cannot erase the journaled copy)." |
| 10 | `Direction = 'inbound' \| 'outbound' \| 'internal'`. |
| 12–22 | **`JournalRecord`** — `id`, `messageId`, `direction`, `from`, `to[]`, `subject`, **`body`** (full body captured), `dataClasses[]`, `journaledAt`. Structurally satisfies both `RetainedRecord` and `HoldableRecord`, which is what lets retention and holds evaluate it directly. |
| 24–32 | `JournalInput` — same identity fields, `dataClasses?` optional (classifier fills the gap). |
| 34–43 | **`classify(input)`** — "naive content classifier": lowercased subject+body haystack; always includes `'default'` (:37); regex adds `financial` (`invoice\|payment\|salary\|account number\|iban`, :38), `pii` (`ssn\|passport\|date of birth\|home address`, :39), `legal` (`lawsuit\|subpoena\|nda\|confidential legal`, :40), `hr` (`offer letter\|termination\|performance review`, :41). |

### 1.3 `src/domain/hold.ts` (42 lines) — SYS-CMP-004

| Lines | Content |
| --- | --- |
| 1–6 | Header: "A hold preserves matching records regardless of retention rules; a held record can never be auto-purged until every covering hold is released." |
| 8–18 | `LegalHold { id, name, custodians[], keyword?, active, createdAt, releasedAt? }` — custodians match against from/to; keyword must appear in subject/body. |
| 20–25 | `HoldableRecord { from, to[], subject, body }`. |
| 27–38 | **`holdMatches(hold, record)`** — inactive holds never match (:28); custodian hit when the custodian list is **empty (matches everyone)** or any custodian appears among `[from, ...to]` (**exact, case-sensitive** address comparison, :29–31); optional keyword is a case-insensitive substring over subject+body (:33–36). |
| 40–42 | `isUnderHold(holds, record)` — any-match over the hold list. |

### 1.4 `src/domain/footer.ts` (22 lines) — SYS-CMP-006

| Lines | Content |
| --- | --- |
| 5–10 | `FooterRule { enabled, text, externalOnly? }`. |
| 12–16 | `shouldAppendFooter(rule, isExternal)` — disabled → never; `externalOnly && !isExternal` → no; else yes. |
| 18–22 | **`applyFooter(body, rule, isExternal)`** — no-op when not applicable; **idempotent**: if `body` already contains `rule.text`, return unchanged (:20); else append with the RFC-3676-style signature separator **`\n\n-- \n`** (:21). |

### 1.5 `src/domain/backup.ts` (72 lines) — SYS-NFR-011

| Lines | Content |
| --- | --- |
| 1–6 | Header: **"Archival is NOT backup."** Separate capability: snapshot catalog + point-in-time restore selection against RPO/RTO objectives. |
| 8–14 | `Snapshot { id, at /* epoch ms */, kind: 'full' \| 'incremental', sizeBytes }`. |
| 16–23 | `RecoveryObjective { rpoMinutes, rtoMinutes }`; **`DEFAULT_OBJECTIVE = { rpoMinutes: 15, rtoMinutes: 60 }`**. |
| 25–35 | `RestorePlan { base, increments[], targetTime, achievedTime /* ≤ targetTime */, rpoMetMinutes, meetsRpo }`. |
| 37–63 | **`planPointInTimeRestore(snapshots, targetTime, objective)`** — filter to snapshots `at <= targetTime`, sorted ascending (:46); find the **last full** among them (:47); none → throw `'No full snapshot at or before the target time; cannot restore.'` (:48–50); base = that full, increments = **everything after it** in the eligible list (:51–52); `achievedTime` = last increment's time, else the base's (:53); `rpoMetMinutes = (targetTime - achievedTime) / 60000` and `meetsRpo` against the objective (:54–62). **Never overshoots**: only `at <= targetTime` snapshots are considered. |
| 65–72 | `backupFreshnessOk(latestSnapshotAt, now, objective)` — monitoring/alerting check: age in minutes ≤ RPO (:71). |

### 1.6 `src/application/compliance-service.ts` (141 lines)

| Lines | Content |
| --- | --- |
| 1–12 | Imports: domain-core errors, journal/retention/hold domain, port types. |
| 14–23 | `ComplianceDeps { store, holds, clock, ids, auditExport, retentionRules, archivalEnabled }` — `archivalEnabled` is SYS-CMP-001: "when false the service is dormant." |
| 25–36 | `PurgeReport { scanned, purged[], retainedByHold[] }`; `ExportBundle { query, count, records, exportRef }`. |
| 41–59 | **`journal(input)`** (SYS-CMP-001/003) — throws `ValidationError('archival service is not enabled')` when dormant (:43–45); builds a `JournalRecord` with id `jr-N`, caller-supplied `dataClasses` **or** `classify(input)` (:54), clock timestamp (:55); `store.put`. |
| 61–72 | **`search(query)`** (SYS-CMP-004 eDiscovery) — full scan of `store.all()` with four AND-ed filters: `custodian` exact-membership in `[from, ...to]` (:66), case-insensitive `keyword` over subject+body (:67), `from`/`to` date bounds on `journaledAt` (:68–69). |
| 74–79 | **`exportSearch(query, name = 'ediscovery')`** — search, then `auditExport.export(name, records)`; returns the bundle **including full records** (:78). |
| 81–97 | **`placeHold(input)`** — id `hold-N`, `custodians ?? []`, optional keyword, `active: true`, clock-stamped. |
| 99–105 | **`releaseHold(id)`** — `NotFoundError` on unknown id; immutable copy `{ ...hold, active: false, releasedAt }`. |
| 107–127 | **`purgeExpired()`** (SYS-CMP-002 + hold-beats-retention) — snapshot `now`, `store.all()`, `holds.active()`; per record: skip unless `isPurgeable` (:118); **held records are counted in `retainedByHold` and skipped** (:119–122); otherwise **`store.remove(record.id)`** — a hard delete (:123) — and counted in `purged`. |
| 129–134 | **`retentionFor(id)`** — diagnostics: `NotFoundError` or the record's `effectiveRetention` verdict. |
| 136–140 | **`exportAudit(name = 'audit-warehouse')`** (SYS-CMP-005) — exports **the entire journal** (`store.all()`) to the warehouse port. |

### 1.7 `src/ports/outbound/ports.ts` (36 lines)

| Lines | Content |
| --- | --- |
| 4–10 | `Clock`, `IdGenerator` (same shapes as the sibling services). |
| 12–17 | `SearchQuery { custodian?, keyword?, from?, to? }`. |
| 19–24 | **`ArchiveStore`** — `put`, `get`, `all`, **`remove`** (the purge hook). |
| 26–31 | **`HoldStore`** — `put` (upsert doubles as release), `get`, `active()`, `all()`. |
| 33–36 | **`AuditExportPort { export(name, payload): Promise<string> }`** — SYS-CMP-005 warehouse hand-off; returns an export ref. |

### 1.8 `src/adapters/outbound/in-memory.ts` (65 lines)

| Lines | Content |
| --- | --- |
| 11–24 | `SystemClock`; `SequentialIds` (per-prefix counters — `jr-1`, `hold-1`, …; reset on restart). |
| 26–40 | `InMemoryArchiveStore` — `Map<string, JournalRecord>`; `remove` = `Map.delete` (:37–39) — purge is irreversible in-process. |
| 42–56 | `InMemoryHoldStore` — `Map<string, LegalHold>`; `active()` filters `h.active` (:50–52). |
| 58–65 | `CapturingAuditExport` — appends `{ name, payload, ref }` and returns `export-<name>-<n>` (:60–64). The "warehouse" is an array. |

### 1.9 `src/index.ts` (58 lines)

| Lines | Content |
| --- | --- |
| 1–21 | Barrel exports: all five domain modules, service, port types, in-memory adapters. |
| 33–37 | **`DEFAULT_RETENTION`**: `ret-default` default/365 d; `ret-financial` financial/**2555 d (~7 y)**; `ret-legal` legal/**indefinite** (retentionDays 0, ignored). |
| 39–58 | **`createComplianceArchival(overrides = {})`** — in-memory store/holds/auditExport unless overridden, `SystemClock`, `SequentialIds`, `DEFAULT_RETENTION`, **`archivalEnabled: true`**. Returns `{ service, store, holds, auditExport }`. |

### 1.10 Tests

| File | Lines | Covers |
| --- | --- | --- |
| `tests/unit/compliance-archival.test.ts` | 142 | Retention longest-wins/indefinite, journal+purge lifecycle, hold-beats-retention, release→purge, search/export, footer idempotence, audit export (§7). |
| `tests/unit/backup.test.ts` | 44 | Restore-plan selection, no-overshoot, RPO miss, no-full-snapshot error, freshness (§7). |

---

## 2. Domain model

### 2.1 RetentionRule / RetentionVerdict (SYS-CMP-002)

| Field | Notes |
| --- | --- |
| `dataClass` | `'default'` rules apply to **every** record (retention.ts:38) |
| `retentionDays` | Days from `journaledAt`; longest applicable wins |
| `indefinite?` | Trumps all day counts → `expiresAt: null` |

Invariants:
- **Longest-wins**: the governing rule is the max `retentionDays` among applicable rules (retention.ts:49–50) — obligations accumulate, they never shorten.
- **Indefinite dominates** (:44–47); **no applicable rules = keep forever** (:40–42) — the fail-safe direction is retention, never accidental purge.
- Defaults (index.ts:33–37): 365 d default, 2555 d financial, indefinite legal.

### 2.2 JournalRecord (SYS-CMP-003)

Full-body, immutable-by-convention capture (journal.ts:12–22). `dataClasses` always contains `'default'` when classifier-derived (journal.ts:37) — so the default retention rule always applies. The record shape deliberately embeds `HoldableRecord` and `RetainedRecord`, letting `isUnderHold` and `isPurgeable` consume it without mapping.

Note "immutable" is enforced by the service never exposing an update path — the store itself is an upsert Map (§8 #6).

### 2.3 LegalHold (SYS-CMP-004)

States: `active: true` → (release) → `active: false` + `releasedAt`. Matching semantics (hold.ts:27–38): inactive never matches; empty custodian list = org-wide hold; custodian match is exact string equality against from/to; keyword is case-insensitive substring. **Hold beats retention** is not a domain rule here — it's enforced in the application's purge loop ordering (§3.3).

### 2.4 FooterRule (SYS-CMP-006)

Idempotent, external-only-capable append with `\n\n-- \n` separator (footer.ts:18–22). Substring-based idempotence: a body merely *quoting* the footer text also suppresses re-append — acceptable, favours under-appending.

### 2.5 Snapshot / RecoveryObjective / RestorePlan (SYS-NFR-011)

RPO 15 min / RTO 60 min defaults (backup.ts:23). Plan invariants: base = last full ≤ target; increments = all eligible snapshots after the base (assumes a linear chain — see §8 #8); `achievedTime ≤ targetTime` always; `meetsRpo` compares the gap to the objective. Distinct from archival by design (backup.ts:4–5).

---

## 3. Application logic

### 3.1 Journal capture

`journal()` (compliance-service.ts:42–59) is the single write path: gate on `archivalEnabled` (SYS-CMP-001), stamp id + clock, classify when the caller didn't. The classifier's output *drives retention* — a message that trips the `financial` regex is kept ~7 years by default (§8 #4). Nothing in this service is called by mail flow yet; inbound-security's `JournalPort` (its capturing fake) is the intended producer seam, and the admin console only reads.

### 3.2 eDiscovery: search & export

`search()` (:62–72) is a predicate scan (no index) — custodian exact, keyword substring, date window. `exportSearch()` (:75–79) and `exportAudit()` (:137–140) ship **full record bodies** through `AuditExportPort` — eDiscovery by design, no redaction (§8 #5). The port returns an opaque `exportRef` for chain-of-custody bookkeeping; the capturing adapter fabricates `export-<name>-<n>`.

### 3.3 `purgeExpired()` — hold beats retention

The ordering at compliance-service.ts:117–126 is the compliance-critical logic:

```
for each record in store.all():
  1. isPurgeable(record, retentionRules, now)?   — no  → continue (still under retention)
  2. isUnderHold(activeHolds, record)?           — yes → retainedByHold, continue   ← hold wins
  3. store.remove(record.id)                     — hard delete → purged
```

The hold check is evaluated **after** purgeability and **before** removal, so a hold always preserves an otherwise-expired record; only records that are both expired *and* unheld are removed. `holds.active()` is fetched once per run, so a hold released mid-scan cannot half-apply. The delete is a hard `Map.delete` with no tombstone or purge-audit record (§8 #6).

`releaseHold()` then re-exposes records to the next purge run — verified end-to-end by test (:95–114).

### 3.4 Point-in-time restore planning

`planPointInTimeRestore` (backup.ts:41–63) is pure planning — no I/O, no restore execution. Selection is "closest point ≤ target": last full, then every later eligible incremental. An RPO evaluation rides along so monitoring can alert on unrecoverable windows; `backupFreshnessOk` (:66–72) is the standing freshness probe. No caller wires real snapshot catalogs yet.

---

## 4. Ports & adapters

```
              ComplianceArchivalService (application)
        ┌──────────┬──────────┬──────────────┬─────────────┐
        ▼          ▼          ▼              ▼             ▼
   ArchiveStore  HoldStore  AuditExportPort  Clock   IdGenerator
        │          │          │
        ▼          ▼          ▼
  InMemoryArchive InMemoryHold CapturingAuditExport      (adapters/outbound/in-memory.ts)
```

- Five outbound ports, no inbound adapter — a pure library service, composed in-process.
- The domain modules (`retention`, `journal`, `hold`, `footer`, `backup`) are dependency-free pure functions; `footer` and `backup` aren't even touched by the service class — they're exported for callers (send path, ops tooling) to use directly.
- Producer seam: inbound-security's `JournalPort { journal(messageId, disposition) }` is *narrower* than `JournalInput` (no body/addresses), so real wiring needs an adapter that enriches the hand-off — the seam exists but the bridge does not (§8 #3).

---

## 5. Persistence ("DB") schema

**In-memory only — there is no database; nothing is durable on disk today.** All three "stores" are process-local Maps/arrays (adapters/outbound/in-memory.ts).

| Store | Structure | Contents | Durability |
| --- | --- | --- | --- |
| `InMemoryArchiveStore.records` | `Map<string, JournalRecord>` (:27) | Full-body journal, keyed `jr-N` | **None** — restart wipes the archive |
| `InMemoryHoldStore.holds` | `Map<string, LegalHold>` (:43) | Holds keyed `hold-N`; release is an upsert of `active: false` | **None** |
| `CapturingAuditExport.exports` | `{ name, payload, ref }[]` (:59) | "Warehouse" exports incl. full record payloads | **None** |

For a service whose entire purpose is *retention*, this is the headline gap: the SYS-CMP-003 guarantee ("a later delete cannot erase the journaled copy") currently only holds within one process lifetime, and `SequentialIds` restarting at 1 would collide with any externally persisted refs. The admin console instance additionally starts empty every boot — its journal count card reads 0 until something journals in-process.

---

## 6. UI flow

Admin console (`apps/admin-console/`), nav entry `Compliance` at `components/admin-nav.tsx:28`.

- **Composition** — `lib/platform.ts:98`: `compliance: createComplianceArchival().service` (defaults; `ensureSecuritySeeded()` seeds quarantine/deliverability data but journals **nothing** into compliance).
- **Page** — `app/(admin)/compliance/page.tsx` (server component, `force-dynamic` :13): calls `ensureSecuritySeeded()` (:16) then **`platform.compliance.search({}).catch(() => [])`** for a live journal snapshot (:19), and renders four **read-only status cards** (:26–111):

| Card | Badge | Claim (SYS id) |
| --- | --- | --- |
| Archival service | `✓ Active` (:38) | Complete-capture journaling (SYS-CMP-001/003) |
| Retention | `Longest-rule wins` (:59) | Longest applicable obligation governs purge (SYS-CMP-002) |
| Legal holds | `eDiscovery ready` (:80) | Holds preserve beyond retention; search + export verified (SYS-CMP-004) |
| Journaled records | `{journaled.length}` (:102) | Live count "(this in-memory profile)" (:107) |

There is **no interactive surface**: no place-hold/release-hold UI, no search/export UI, no purge trigger, no retention-rule editor. The "Archival service ✓ Active" badge is hardcoded, not derived from `archivalEnabled` (§8 #9). The journaled-records count is the only live datum — and in the current composition it is always 0 because nothing journals.

There is no deployed daemon for this service; it ships only inside the admin-console process today.

---

## 7. Tests & enforced invariants

`pnpm --filter @email-platform/compliance-archival test:unit` (vitest; `FakeClock` from `@email-platform/testkit`).

### `tests/unit/compliance-archival.test.ts` (142 lines)

| Invariant | Where |
| --- | --- |
| Multi-class record governed by the longest rule (`financial` 2555 d beats `default` 30 d) | :13–23 |
| Indefinite (legal) rule → `expiresAt: null` | :25–32 |
| Journal + purge lifecycle: nothing purged at day 10 of a 30-day rule; purged at day 35 (FakeClock advance) | :36–60 |
| **Hold beats retention**: expired-but-held record lands in `retainedByHold`, not `purged` | :64–85 |
| Held records remain searchable (keyword) and exportable (custodian; bundle count + warehouse capture) | :87–92 |
| **Release → purge**: hold released, next `purgeExpired` removes the record | :95–114 |
| Footer: appended for external only, exactly once (idempotent), internal untouched | :117–125 |
| Audit export ships the full journal and returns an export ref | :127–142 |

### `tests/unit/backup.test.ts` (44 lines)

| Invariant | Where |
| --- | --- |
| Base = latest full before target; later increments applied; RPO met (2 ≤ 15 min) | :14–21 |
| **Never overshoots**: target between snapshots restores to the earlier point | :23–28 |
| RPO miss reported when the nearest point is too old | :30–34 |
| No full snapshot before target → throws | :36–38 |
| Freshness check: 10 min fresh, 20 min stale against 15-min RPO | :40–43 |

---

## 8. Risks / gaps

1. **Nothing durable** (§5). The archive, holds, and export "warehouse" are process memory. Every SYS-CMP guarantee (immutable capture, retention, hold preservation) currently ends at process exit — the inverse of what a compliance archive promises. A file/DB `ArchiveStore` + `HoldStore` is the prerequisite for everything else.
2. **Hard-delete purge with no audit trail.** `purgeExpired` calls `store.remove` (compliance-service.ts:123) — no tombstone, no purge-event record, no export-before-purge. `PurgeReport` is returned to the caller and then lost; a regulator asking "what was purged and under which rule" cannot be answered.
3. **Journaling has no producer.** No mail path calls `journal()`. Inbound-security's `JournalPort` hand-off carries only `(messageId, disposition)` — too narrow for `JournalInput` (needs from/to/subject/body) — and lands in a capturing fake anyway. Outbound/internal mail has no seam at all. "Complete-capture" is aspirational until this bridge is built.
4. **Naive regex `classify()` drives retention** (journal.ts:35–43). Substring/regex hits on words like "payment" or "termination" decide whether a record is kept 1 year, 7 years, or forever. False positives over-retain (costly, PII-liability); false negatives under-retain (compliance breach: an invoice email that avoids the trigger words gets 365 d, not 2555 d). Caller-supplied `dataClasses` bypasses the classifier entirely with no validation of who may assert a class.
5. **Exports ship full bodies with no redaction or access control.** `exportSearch`/`exportAudit` (compliance-service.ts:75–79, 137–140) hand complete message bodies to whatever implements `AuditExportPort`, with no actor identity, no justification (contrast inbound-security's SYS-INB-009 audit gate), and no PII redaction. By design for eDiscovery — but the missing authz around it is real.
6. **"Immutable" journaling is unenforced.** `ArchiveStore.put` is an upsert (in-memory.ts:28–30); calling `put` with an existing id silently rewrites history. The service never does this, but the port permits it — a WORM-style store (put-once, no overwrite) would make SYS-CMP-003 structural.
7. **Hold matching is exact-string on addresses** (hold.ts:29–31). Case differences (`Witness@x.com`), plus-addressing, or display-name-wrapped addresses evade a custodian hold; keyword holds are substring-only. Fine in-memory; dangerous semantics to carry into a real deployment.
8. **Restore-plan increments assume a single linear chain.** `planPointInTimeRestore` appends *every* eligible snapshot after the last full (backup.ts:52) — with parallel/overlapping incremental chains this would mix lineages. Also nothing wires real snapshot catalogs, and RTO is declared but never evaluated.
9. **UI is a status veneer.** The compliance page's `✓ Active`, `Longest-rule wins`, and `eDiscovery ready` badges are hardcoded strings (page.tsx:38, 59, 80), not derived from service state (`archivalEnabled` is never read); there is no operator surface for holds, search, export, or purge. The one live number (journal count) is 0 in the current composition.
10. **`footer`/`backup` domain modules have no production caller.** `applyFooter` is not invoked by any send path and the backup planner by any ops tooling — both are tested library code awaiting integration, same pattern as inbound-security's BEC/SLA modules.
