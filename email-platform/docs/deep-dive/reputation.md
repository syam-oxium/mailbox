# reputation — Deep Dive

> Sender-reputation strategy as code: the open/closed × own-IP/relay posture forks with table-stakes enforcement, geometric IP-warming plans, complaint-rate/score monitoring that pauses sending on degradation, relay-portability rules with a fixed migration-to-own-IP plan, and cost/benefit evaluation of reputation programs. Implements **CAP-REP** (Doc-1 §4.13), acceptance criteria **SYS-REP-001…008**. **Fully pure**: no ports, no adapters, no I/O anywhere — the only state is four fields on the service instance.

Package: `@email-platform/reputation` (`services/reputation/package.json:2`). Dependencies: `@email-platform/contracts` (unused in src), `@email-platform/domain-core` (`ValidationError`), `@email-platform/testkit` (unused in src/tests).

---

## 1. Source map

```
services/reputation/
├── src/
│   ├── domain/
│   │   ├── posture.ts     (64 lines)  F1/F2 forks + table-stakes
│   │   ├── warming.ts     (42 lines)  geometric ramp plan
│   │   ├── monitoring.ts  (41 lines)  pause-on-degradation
│   │   ├── relay.ts       (70 lines)  relay portability + migration plan
│   │   └── programs.ts    (37 lines)  program adoption cost/benefit
│   ├── application/
│   │   └── reputation-service.ts (58 lines)  ReputationService
│   └── index.ts           (12 lines)  barrel + createReputation
└── tests/unit/
    ├── reputation.test.ts     (90 lines)
    └── relay-programs.test.ts (45 lines)
```

### `src/domain/posture.ts` — SYS-REP-001/002/004/008

Header (`posture.ts:1-6`): "F1: open (sends to external receivers) vs closed (internal-only). F2: own-IP egress vs relay through a reputation-bearing provider."

| Symbol | Lines | Account |
| --- | --- | --- |
| `SystemOpenness` / `EgressMode` | `posture.ts:9-10` | `'open' \| 'closed'` (F1); `'own_ip' \| 'relay'` (F2). |
| `ReputationDecision` | `posture.ts:12-19` | The two fork choices plus two conditional attestations: `migrationToOwnIpDocumented?` (required for relay, SYS-REP-004) and `externalSendingDisabled?` (required for closed, SYS-REP-008). |
| `TableStakes` | `posture.ts:21-28` | Six booleans: `spf`, `dkim`, `dmarc`, `ptrFcrdns`, `tlsMtaSts`, `oneClickUnsubscribe` — the technical prerequisites for sending externally. |
| `tableStakesComplete` | `posture.ts:36-38` | Conjunction of all six (SYS-REP-002). |
| `evaluatePosture` | `posture.ts:40-57` | Collects reason codes: open without full table-stakes → `open-system-missing-table-stakes` (`:46-48`); relay without a documented migration path → `relay-requires-documented-migration-path` (`:49-51`); closed without `externalSendingDisabled === true` → `closed-system-must-disable-or-scope-external-sending` (`:52-54` — note the strict `!== true`, so `undefined` fails). `valid = reasons.length === 0`. |
| `assertValidPosture` | `posture.ts:59-64` | Throws `ValidationError` with the joined reasons when invalid. |

### `src/domain/warming.ts` — SYS-REP-003

| Symbol | Lines | Account |
| --- | --- | --- |
| `WarmingDay` | `warming.ts:6-9` | `{ day, maxVolume }` — 1-indexed days. |
| `generateWarmingPlan` | `warming.ts:15-35` | Validation: `startVolume <= 0` or `targetVolume < startVolume` → `ValidationError` (`:21-23`); `days < 1` → `ValidationError` (`:24`). Ramp (`:26-31`): day 1 = `startVolume`; each subsequent day multiplies by `growthFactor` (default `1.4`, `:19`), each entry `Math.min(Math.round(volume), targetVolume)` so the curve plateaus at target once reached. Final override (`:32-33`): **the last day is unconditionally replaced with `maxVolume: targetVolume`** — guaranteeing the plan "reaches target" but capable of a huge final-day jump when `days` is too short for the growth factor (see §8). |
| `withinWarmingCap` | `warming.ts:38-42` | Finds the day's entry; **`false` for any day not in the plan** (`:40` — before day 1, after the last day, or when no plan exists), else `volume <= maxVolume`. Post-plan sends are therefore blocked, not unlimited. |

### `src/domain/monitoring.ts` — SYS-REP-005/006

| Symbol | Lines | Account |
| --- | --- | --- |
| `COMPLAINT_HARD_LIMIT` | `monitoring.ts:6` | `0.003` (0.30%) — **an independent re-declaration of deliverability's `SPAM_RATE_HARD_LIMIT`** (`services/deliverability/src/domain/telemetry.ts:8`). |
| `COMPLAINT_TARGET` | `monitoring.ts:7` | `0.001` (0.10%) — declared, exported, and **referenced by no code path** (the pause logic never reads it). |
| `ReputationSample` | `monitoring.ts:9-14` | `{ at, complaintRate, score }`; `score` is "receiver-reported reputation 0..100 (higher is better)". |
| `SendingStatus` / `ReputationState` | `monitoring.ts:16-21` | `'sending' \| 'paused'` plus an optional reason code. |
| `evaluateSendingStatus` | `monitoring.ts:24-41` | Algorithm in §3: hard-limit check on the **latest sample only**, then a sharp-drop check against the **immediately previous sample only**. |

### `src/domain/relay.ts` — SYS-REP-004

| Symbol | Lines | Account |
| --- | --- | --- |
| `RelayConfig` | `relay.ts:7-14` | `provider`, `retainOwnDomains` ("mail is sent from our own domains … so domain reputation is ours"), `retainOwnDkim` ("we sign with our own DKIM keys … so we can move providers"), `dedicatedIp`. |
| `MigrationStage` / `RelayPosture` | `relay.ts:16-26` | Stage = `{step, name, description}`; posture = config + migration path + `dependencyAccepted: { accepted: true; rationale }` — the type literally only admits `accepted: true` (`:25`), i.e. **acceptance is definitionally always true** once a posture is built. |
| `assertRelayPortable` | `relay.ts:29-35` | Throws plain `Error` (not `ValidationError`) unless both `retainOwnDomains` and `retainOwnDkim` — reputation portability is the non-negotiable. `dedicatedIp` is *not* required. |
| `migrationToOwnIpPlan` | `relay.ts:37-61` | Returns the fixed five-stage plan: 1 Provision dedicated IP (PTR/rDNS), 2 Warm up ("per the warming schedule" — prose reference to `warming.ts`, not a code link), 3 Split traffic, 4 Cutover (relay kept as fallback), 5 Decommission relay. Static data — no parameters, no state machine. |
| `buildRelayPosture` | `relay.ts:63-70` | `assertRelayPortable` then assemble posture with the fixed plan and the caller's rationale. |

### `src/domain/programs.ts` — SYS-REP-007

| Symbol | Lines | Account |
| --- | --- | --- |
| `ProgramType` | `programs.ts:6` | `'feedback-loop' \| 'certification' \| 'allowlist' \| 'monitoring'`. |
| `ReputationProgram` | `programs.ts:8-15` | `{ name, type, benefit 0–1, cost 0–1 }` (estimates; no validation of the 0–1 range). |
| `ProgramDecision` | `programs.ts:17-20` | Program + `adopt` + generated `rationale` string. |
| `evaluatePrograms` | `programs.ts:23-37` | Adopt iff `benefit >= benefitThreshold` (default `0.5`) **and** `benefit - cost >= 0.2` (`:28`). Emits an "Adopt:"/"Skip:" rationale with the numbers baked in (`:32-34`). Pure map — no state. |

### `src/application/reputation-service.ts`

| Symbol | Lines | Account |
| --- | --- | --- |
| `ReputationService` | `reputation-service.ts:15-58` | Four private fields: `decision?`, `tableStakes?`, `warmingPlan: WarmingDay[] = []`, `samples: ReputationSample[] = []` (`:16-19`). Methods in §3. Notably, **the relay and programs domain modules are exported but not surfaced** on the service — callers use `buildRelayPosture`/`evaluatePrograms` directly. |

### `src/index.ts`

Re-exports all five domain modules + the service (`index.ts:1-6`); `createReputation()` → `new ReputationService()` (`index.ts:10-12`). No adapters to wire — the factory takes no arguments.

---

## 2. Domain model

### Posture

| Field | Values | Invariant |
| --- | --- | --- |
| `openness` (F1) | open / closed | open ⇒ all six table-stakes true (`posture.ts:46-48`) |
| `egress` (F2) | own_ip / relay | relay ⇒ `migrationToOwnIpDocumented === truthy` (`:49-51`) |
| `externalSendingDisabled` | boolean? | closed ⇒ must be exactly `true` (`:52-54`) |
| `TableStakes` | 6 booleans | conjunction gate, no partial credit (`:36-38`) |

Valid posture matrix: open/own_ip needs stakes; open/relay needs stakes + documented migration; closed/* needs `externalSendingDisabled: true` (closed does **not** require table-stakes — an internal-only system may skip them).

### Warming

| Field | Meaning | Invariant |
| --- | --- | --- |
| `startVolume` | day-1 cap | `> 0` and `<= targetVolume` (`warming.ts:21-23`) |
| `growthFactor` | daily multiplier | default 1.4; per-day cap = `min(round(start·1.4^(day-1)), target)` (`:29-30`) |
| final day | forced | always exactly `targetVolume` (`:33`) |
| out-of-plan day | — | `withinWarmingCap` → `false` (`:40`) |

### Monitoring

| Field | Meaning | Invariant |
| --- | --- | --- |
| `complaintRate` | fraction 0–1 | pause at `>= 0.003` — **inclusive**, unlike deliverability's strict `<` compliance check (`monitoring.ts:28` vs `telemetry.ts:41`) |
| `score` | 0–100 | pause when `prev.score - latest.score >= 20` (`monitoring.ts:35`) |
| samples | append-only list | only the last one (hard limit) or last two (trend) are ever read |

### Relay / programs

| Field | Invariant |
| --- | --- |
| `retainOwnDomains` + `retainOwnDkim` | both required or `assertRelayPortable` throws (`relay.ts:30-34`) |
| `dependencyAccepted.accepted` | type-level `true` (`relay.ts:25`) |
| adopt decision | `benefit >= 0.5 && benefit - cost >= 0.2` (`programs.ts:28`) |

---

## 3. Application logic

### `evaluatePosture` / `assertValidPosture` — `posture.ts:40-64`

Reason-code accumulation (never short-circuits, so a doubly-invalid decision reports both reasons), then `valid = reasons.length === 0`. The assert variant wraps the reasons into a `ValidationError` message. Reason strings are stable identifiers (kebab-case) that tests match exactly (`tests/unit/reputation.test.ts:25,30`).

### `generateWarmingPlan(start, target, days, growthFactor = 1.4)` — `warming.ts:15-35`

Geometric ramp: `volume` starts at `start`; each loop iteration pushes `min(round(volume), target)` then multiplies by the factor. Example (the test's plan, `reputation.test.ts:59-62`): `planWarming(50, 100000, 14)` → day 1 = 50, day 2 = 70, … day 13 = 50·1.4¹² ≈ 2839 … and then the **final-day override** slams day 14 to 100000 — a ~35× jump (see §8). When `days` is generous the curve hits `target` naturally and the override is a no-op.

### `withinWarmingCap(plan, day, volume)` — `warming.ts:38-42`

Lookup by exact day number; missing day → `false` (deny). This makes the empty plan (`warmingPlan: []` before `planWarming` is called) deny everything — `canSendVolume` is fail-closed.

### `evaluateSendingStatus(samples)` — `monitoring.ts:24-41`

1. Empty history → `sending` (`:25` — fail-open on no data).
2. `latest.complaintRate >= 0.003` → `paused` / `complaint-rate-exceeded` (`:28-30`). Latest sample only — a breach in an older sample that has since recovered does not pause.
3. With ≥2 samples, `prev.score - latest.score >= 20` → `paused` / `reputation-score-degraded` (`:33-38`). Only consecutive-pair comparison: a slow bleed of 19 points/sample never triggers; the drop must land within one sampling interval.
4. Otherwise `sending` (`:40`). `COMPLAINT_TARGET` (0.10%) plays no role — there is no warning tier.

Pausing is **stateless and self-healing**: status is recomputed from the sample list every call, so a pause lifts as soon as a healthy sample is recorded — there is no sticky "paused until human review" latch.

### `ReputationService` methods — `reputation-service.ts:15-58`

| Method | Lines | Behaviour |
| --- | --- | --- |
| `configurePosture(decision, tableStakes)` | `:22-26` | `assertValidPosture` first (throws on invalid — proven at `reputation.test.ts:50-53`), then stores both. Invalid postures are unrepresentable in stored state. |
| `posture()` | `:28-33` | Returns `{ decision?, tableStakesComplete }` — the boolean recomputed on read; `false` when unconfigured. The admin UI's "Posture: Unset" state comes from `decision` being `undefined` (`apps/admin-console/app/(admin)/deliverability/page.tsx:59-63`). |
| `evaluatePosture(...)` | `:35-37` | Stateless pass-through for what-if checks without committing. |
| `planWarming(start, target, days)` | `:40-43` | Generates (with the default 1.4 factor — not overridable through the service) and **replaces** the stored plan. |
| `canSendVolume(day, volume)` | `:45-47` | `withinWarmingCap` over the stored plan; fail-closed when no plan. |
| `recordSample(sample)` | `:50-53` | Appends (unbounded list; no ordering validation — samples are trusted to arrive chronologically) and returns the freshly evaluated state. |
| `sendingStatus()` | `:55-57` | Recomputes from the full sample list; this is what the admin deliverability page polls (`page.tsx:21`). |

### Relay & programs (service-external)

`buildRelayPosture(config, rationale)` (`relay.ts:63-70`) is the SYS-REP-004 entry point: portability assert → fixed 5-stage plan → always-accepted dependency record. `evaluatePrograms(programs, benefitThreshold = 0.5)` (`programs.ts:23-37`) is the SYS-REP-007 entry point. Neither touches `ReputationService` state.

---

## 4. Ports & adapters

**None — this service is fully pure.** No `ports/` directory, no `adapters/` directory, no inline I/O interfaces (unlike deliverability's `Clock`/`BlocklistMonitor`), no clock injection (all time arrives as data: `ReputationSample.at`, warming `day` numbers), no async code anywhere in `src/`. `createReputation()` (`index.ts:10-12`) takes zero arguments. The README's hexagon boilerplate (`services/reputation/README.md`) describes the platform-wide convention; this service's actual tree has only `domain/` + `application/`.

Consequence: every function is deterministic and trivially testable, but *all* real-world signals (complaint rates, reputation scores, what day of warming it is) must be pushed in by a caller — the service can never observe anything on its own.

---

## 5. Persistence ("DB") schema

**No database, no file store — state is four fields on the `ReputationService` instance and vanishes on restart.**

| State | Where | Shape |
| --- | --- | --- |
| Posture decision | `ReputationService.decision` (`reputation-service.ts:16`) | `ReputationDecision \| undefined` |
| Table stakes | `.tableStakes` (`:17`) | `TableStakes \| undefined` |
| Warming plan | `.warmingPlan` (`:18`) | `WarmingDay[]` (empty until `planWarming`) |
| Samples | `.samples` (`:19`) | `ReputationSample[]`, append-only, unbounded |

The relay/programs modules hold no state at all (pure functions over caller data).

In the admin console the instance lives on the HMR-pinned platform object (`apps/admin-console/lib/platform.ts:100,112-113`), seeded with a 14-day 50→100000 warming plan and one healthy sample (`platform.ts:159-160`).

**What a durable adapter would need:**
1. **Samples as a time-series** (the only growing state): a table `(at, complaint_rate, score)` with the evaluation reading the last N rows; also a retention/window policy, since the in-memory list grows forever.
2. **Posture + table-stakes as a config record** with audit history (who attested `migrationToOwnIpDocumented`, when) — these are governance attestations, not metrics.
3. **Warming plan + a `startedAt` anchor**: the current model has no calendar mapping — `day` is an abstract integer the caller must derive; a durable version needs `(plan_id, started_at, day, max_volume)` so "today's cap" is computable.
4. **A pause latch** if operational practice wants pauses to require human clearance — the pure recomputation (§3) would otherwise auto-resume on the next good sample.

---

## 6. UI flow

All UI consumption is in the **admin console**; webmail imports nothing from this service (repo-wide grep for `@email-platform/reputation` matches only `apps/admin-console/lib/platform.ts:26`).

- **Composition**: `createReputation()` at `apps/admin-console/lib/platform.ts:100`, field `reputation` on the platform object (`:47`).
- **Seeding** (`platform.ts:159-160`): `planWarming(50, 100000, 14)` and one sample `{ complaintRate: 0.0008, score: 92 }` — healthy, so the console boots showing "Sending".
- **Deliverability page** (`apps/admin-console/app/(admin)/deliverability/page.tsx`) is the only page that reads it, via two calls: `platform.reputation.sendingStatus()` (`:21`) → the "Sending status" card ("✓ Sending" / "⚠ Paused" plus the reason code, `:39-52`), and `platform.reputation.posture()` (`:22`) → the "Posture" card rendering `"<openness> / <egress>"` or `Unset` (`:53-65`). Because the seed never calls `configurePosture`, **the shipped console always shows "Unset"** for posture.
- **Dashboard** (`apps/admin-console/app/(admin)/dashboard/page.tsx:30-34`): the "Sending mode … Outbound transport (F2)" stat card *looks* like this service's F2 fork but is actually `policy.sendingMode` from admin-control-plane — the F2 concept exists in two unlinked places.
- **Never surfaced anywhere**: the warming plan/`canSendVolume` (no page, and no send path consults it), `recordSample` (nothing feeds live samples after the seed), `buildRelayPosture`, `migrationToOwnIpPlan`, `evaluatePrograms`, `configurePosture` (no admin form exists to set posture or attest table-stakes).
- The `DeliverabilityPanel` component's "There is no single reputation score" disclaimer (`apps/admin-console/components/deliverability-panel.tsx:26-29`, tested at `apps/admin-console/test/admin-surfaces.test.tsx:34`) is a deliberate UI-RISK-12/15 design stance that this service's `score` field slightly undercuts — the domain does model a single 0–100 receiver score (`monitoring.ts:12-13`), it just isn't shown.

---

## 7. Tests & enforced invariants

### `tests/unit/reputation.test.ts`

| Test | Lines | Invariant enforced |
| --- | --- | --- |
| open needs table-stakes | `:19-26` | `dkim: false` alone invalidates an open/own_ip posture with reason `open-system-missing-table-stakes` |
| relay needs migration doc | `:28-38` | reason `relay-requires-documented-migration-path` without the flag; valid with it |
| closed must disable external | `:40-48` | closed/own_ip invalid without `externalSendingDisabled: true`; valid with it |
| configurePosture throws | `:50-53` | the service refuses to store an invalid posture (open/relay without migration doc) |
| warming ramp | `:57-65` | 14-day 50→100000 plan: length 14, day 1 = 50, day 14 = 100000 (the forced final day), `canSendVolume(1, 40)` true / `(1, 5000)` false |
| warming validation | `:67-69` | `generateWarmingPlan(0, 100, 5)` throws |
| complaint pause | `:73-77` | single sample at 0.4% → paused / `complaint-rate-exceeded` |
| score-drop pause | `:79-89` | 95 → 70 (drop 25 ≥ 20) with healthy complaint rates → paused / `reputation-score-degraded` |

### `tests/unit/relay-programs.test.ts`

| Test | Lines | Invariant enforced |
| --- | --- | --- |
| portability assert | `:10-19` | `retainOwnDomains: false` throws `/portable/` |
| relay posture build | `:21-29` | 5-stage migration path, stage 1 named "Provision dedicated IP", dependency accepted |
| plan ordering | `:31-33` | last stage matches `/Decommission/` |
| program adoption | `:37-44` | benefit 0.8 / cost 0.1 adopted; benefit 0.55 / cost 0.5 skipped (net 0.05 < 0.2) |

**Not tested**: the exact-threshold cases (complaintRate exactly 0.003 pauses — inclusive `>=`; score drop of exactly 20 pauses; benefit exactly 0.5 with cost ≤ 0.3 adopts), `withinWarmingCap` for out-of-plan days, empty-sample `sendingStatus`, pause auto-recovery on the next healthy sample, the final-day volume jump, `targetVolume < startVolume` validation, unbounded sample growth.

---

## 8. Risks / gaps

1. **Warming final-day jump** (`warming.ts:32-33`): the unconditional last-day override guarantees "reaches target" at the cost of potentially annihilating the ramp — the test's own plan jumps from ≈2839 (day 13) to 100000 (day 14), a ~35× single-day increase that defeats the entire purpose of warming (receivers throttle exactly this pattern). The generator should instead reject `(start, target, days, factor)` combinations that can't reach target smoothly — e.g. require `start·factor^(days-1) ≥ target` — or extend `days`.
2. **Duplicated 0.30%/0.10% thresholds**: `COMPLAINT_HARD_LIMIT`/`COMPLAINT_TARGET` (`monitoring.ts:6-7`) duplicate deliverability's `SPAM_RATE_HARD_LIMIT`/`SPAM_RATE_TARGET` (`services/deliverability/src/domain/telemetry.ts:8-9`), with a comparison-direction mismatch on top: deliverability is compliant while `spamRate < 0.003` (strict), reputation pauses when `complaintRate >= 0.003` (inclusive) — at exactly 0.30% both services flag, but only by coincidence of the two independent expressions. The admin panel hard-codes a third copy (`deliverability-panel.tsx:56`). These belong in one shared constants module.
3. **`COMPLAINT_TARGET` is dead code** (`monitoring.ts:7`): exported, commented ("0.10%"), never read — there is no warning tier between "fine" and "paused", so operators get no early signal as complaint rates climb toward the cliff.
4. **Pause is advisory and self-lifting**: nothing enforces `paused` — no send path consults `sendingStatus()` (only the admin card renders it, §6), and because status is recomputed per call (§3), one healthy sample silently resumes sending with no human acknowledgment. SYS-REP-005/006's "sends are paused" is currently a dashboard label, not a control.
5. **Trend detection is a two-point window** (`monitoring.ts:33-38`): a gradual decline (e.g. −15/sample for four samples = −60 total) never pauses; only single-interval cliffs of ≥20 do. No multi-sample slope, no complaint-rate trend at all.
6. **Warming is unenforced and calendar-less**: `canSendVolume` fail-closes correctly but nobody calls it outside tests; there is no `startedAt`, so mapping "today" to a plan `day` is undefined; the growth factor can't be tuned through the service (`reputation-service.ts:41` hard-passes the default); and `planWarming` silently replaces any in-flight plan.
7. **Posture attestations are honor-system booleans**: `migrationToOwnIpDocumented` and `externalSendingDisabled` are caller-asserted flags with no linkage to evidence (the actual `RelayPosture`/`migrationToOwnIpPlan` artifacts live in a module the service never touches), and `dependencyAccepted.accepted` is type-locked to `true` (`relay.ts:25`) — the "decision" to accept the relay dependency cannot be recorded as *not* accepted. No admin UI exists to set any of this, so production posture is permanently `Unset` (§6).
8. **Unbounded, unvalidated sample history** (`reputation-service.ts:50-53`): `recordSample` appends forever (memory growth in a long-lived process) and trusts chronological ordering — an out-of-order historical sample becomes "latest" and can wrongly pause (or unpause) sending.
9. **Programs/relay modules are inert**: `evaluatePrograms` and `buildRelayPosture` have no callers outside tests — SYS-REP-004/007 are implemented as library functions awaiting an operational surface.
