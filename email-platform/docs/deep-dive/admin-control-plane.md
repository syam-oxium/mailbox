# admin-control-plane — Deep Dive

> The administration control plane: validated org-wide mail policy, a tamper-evident hash-chained audit log, the alert/reporting center, and the platform NFR policy logic (SLO/error budget, HA posture, delegate limits, propagation windows, data residency, feedback cadence). Implements **CAP-WAM** (Doc-1 §4.11); acceptance criteria **SYS-WAM-001…007**, with SYS-WAM-004 (alert center), SYS-WAM-005 (audit), SYS-ADM-003 (policy), and the SYS-NFR-006/007/010/012/014 family carried by `platform-nfr.ts`.

All paths relative to `services/admin-control-plane/`.

---

## 1. Source map

### `src/domain/`

**`src/domain/policy.ts` (25 lines)** — org-wide mail policy (Doc-1 CAP-WAM / SYS-ADM-003; "tunable by admins, scoped to the org or an OU. Validated, never free-form code", 3–6).
- `MailPolicySchema` (7–18): Zod object — `sendingMode: z.enum(['direct','relay']).default('relay')` (8), `externalBannerEnabled` default `true` (9), `attachmentMaxBytes` positive int default `25 * 1024 * 1024` (10–14), `blockedAttachmentExtensions` default `['exe','js','scr','bat','jar']` (15), `dmarcRejectEnforced` default `true` (16), `retentionDays` positive int default `3650` (17).
- `MailPolicy` type inferred from the schema (19); `DEFAULT_POLICY = MailPolicySchema.parse({})` (21).
- `applyPolicyPatch(current, patch)` (23–25): `MailPolicySchema.parse({ ...current, ...patch })` — every patch **re-validates the whole document**, so a patch can never smuggle an invalid field past the schema.

**`src/domain/audit.ts` (42 lines)** — tamper-evident audit log (Doc-1 CAP-WAM SYS-WAM-005, SYS-CMP; "each entry chains the previous entry's hash, so any retro-active edit/deletion is detectable. Admin actions are append-only", 3–6).
- `AuditEntry` (7–16): `seq`, `at` (ISO), `actorUserId`, `action`, `target`, `detail: Record<string, unknown>`, `prevHash`, `hash`.
- `GENESIS_HASH = '0'.repeat(64)` (18) — the chain anchor.
- `computeHash(entry)` (20–31): `sha256Hex(JSON.stringify({...}))` over the seven non-hash fields **in fixed key order** (seq, at, actorUserId, action, target, detail, prevHash) — deterministic serialization is what makes verification reproducible.
- `verifyChain(entries)` (33–41): walks from `GENESIS_HASH`; for each entry checks `prevHash` linkage **and** recomputes the hash. Any edit, reorder, or deletion anywhere in the chain flips the result to `false`.

**`src/domain/alert-center.ts` (77 lines)** — reporting + alert center (Doc-1 SYS-WAM-004, 1–5).
- `AlertKind` (7–13): `risky-allowlist-phishing`, `spoofing-detected`, `suspicious-admin-action`, `deliverability-degraded`, `quota-warning`, `info`. `AlertSeverity` (15). `AlertEvent` (17–22), `RoutedAlert` (24–29: + `severity`, `owners`, `emailAdmins`, `exportToWarehouse`).
- `CRITICAL_KINDS` (31–35): the three security kinds. `severityFor(kind)` (37–41): critical for those, warning for `deliverability-degraded`/`quota-warning`, else info.
- `OwnerRouting` (43–47): `ownersByKind` map + `fallbackOwners`.
- `routeAlert(event, routing)` (49–59): severity + owners (kind-specific or fallback), `emailAdmins: severity === 'critical'`, and `exportToWarehouse: true` **for all events** ("all events are exported to analytics", 57).
- `buildAlertReport(events, routing)` (68–76): totals + critical/warning counts + the routed list.

**`src/domain/platform-nfr.ts` (93 lines)** — cross-cutting platform non-functionals (Doc-1 §8) "as real, testable policy logic" (1–8).
- SYS-NFR-006 (10–42): `DEFAULT_SLO = 0.999` (12); `computeErrorBudget(observedDowntimeMinutes, windowMinutes = 30*24*60, slo)` (23–37) — allowed = window × (1 − slo) ≈ 43.2 min/30 d, returns remaining budget and `breached`; `isHighlyAvailable(replicas, zones)` (40–42): ≥2 replicas **and** ≥2 zones.
- SYS-NFR-007 (44–60): `RECOMMENDED_DELEGATE_LIMIT = 40` (46), `MAX_DELEGATE_LIMIT = 1000` (47); `delegateLimitDecision(active, configured = 40)` (49–60): clamps configured to the max, allows ≤ limit, and sets `requiresThirdPartyLayer` only when the configured limit already sits at/above the hard max.
- SYS-NFR-010 (62–75): `propagationWindow(kind)` — DNS `{typical 60 min, worst 72 h}`, routing `{24 h, 24 h}`.
- SYS-NFR-012 (77–85): `assertRegionAllowed(dataRegion, allowedRegions)` — throws with the allowed set in the message.
- SYS-NFR-014 (87–92): `recommendedPollIntervalHours(providerLagHours = 48)` = `max(24, ceil(lag/2))` — "provider dashboards lag 24–48 h, so polling faster than the lag is wasteful" (89).

### `src/application/`

**`src/application/admin-service.ts` (67 lines)** — the `AdminControlPlane` class.
- `Actor` (8–11): `userId` + `roles`. `AdminServiceDeps` (13–17): `policies`, `audit`, `clock`.
- `getPolicy(scope = 'org')` (22–24): stored policy or `DEFAULT_POLICY`. Note: an **open read** — no role guard.
- `updatePolicy(actor, patch, scope = 'org')` (26–35): guarded by `can(actor.roles, 'admin.mail_policy.manage')` (27–29); read-modify-write through `applyPolicyPatch` (30–31); persists, then **records an audit entry** `('policy.update', scope, { patch })` (33) before returning the new policy.
- `record(actor, action, target, detail = {})` (38–58): the append path — reads `audit.last()` (44), `seq = last.seq + 1` (45), `prevHash = last?.hash ?? GENESIS_HASH` (53), timestamps via the injected clock (48), computes the hash (55), appends. **Not role-guarded** — it is the internal primitive other methods (and the composition) call after their own guards; exposing it as-is to an unauthenticated caller would allow log spam, though never undetected tampering.
- `auditTrail(actor)` (60–66): guarded by `admin.security_center.view` (61–63); returns `{ entries, intact: verifyChain(entries) }` — the integrity verdict is recomputed on every read.

### `src/ports/outbound/`

**`src/ports/outbound/stores.ts` (18 lines)** — `Clock` (4–6); `PolicyStore` (8–11: `get(scope)`, `set(scope, policy)` — scope-keyed, so OU-scoped policies fit without a schema change); `AuditStore` (13–17: `append`, `list`, `last`). The `AuditStore` port has **no delete/update** — append-only is expressed in the interface.

### `src/adapters/outbound/`

**`src/adapters/outbound/in-memory.ts` (33 lines)** — the only adapters that exist: `InMemoryPolicyStore` (5–13: `Map<string, MailPolicy>`), `InMemoryAuditStore` (15–26: an array; `list()` returns a copy at 21), `SystemClock` (28–32). No file/DB adapter exists (see §5, §8).

### Composition root

**`src/index.ts` (26 lines)** — re-exports all four domain modules + the application service + port types + adapters (8–14); `createAdminControlPlane(overrides)` (16–25) defaults every dep to the in-memory adapter.

### `tests/unit/`

`admin-service.test.ts` (39 lines), `alert-center.test.ts` (44), `platform-nfr.test.ts` (63). Support: `package.json`, `tsconfig.json`, `vitest.config.ts`, `README.md`.

---

## 2. Domain model

### MailPolicy (`src/domain/policy.ts:7–19`)

| Field | Type | Default | Constraint |
| --- | --- | --- | --- |
| `sendingMode` | `'direct' \| 'relay'` | `'relay'` | enum |
| `externalBannerEnabled` | `boolean` | `true` | |
| `attachmentMaxBytes` | `number` | 26 214 400 (25 MiB) | int, > 0 |
| `blockedAttachmentExtensions` | `string[]` | `['exe','js','scr','bat','jar']` | |
| `dmarcRejectEnforced` | `boolean` | `true` | |
| `retentionDays` | `number` | 3650 | int, > 0 |

Invariant: a `MailPolicy` value can only be produced by the schema (`DEFAULT_POLICY` at 21, `applyPolicyPatch` at 23–25), so no invalid policy ever reaches a store.

### AuditEntry (`src/domain/audit.ts:7–16`)

| Field | Type | Notes |
| --- | --- | --- |
| `seq` | `number` | 1-based, monotonic per chain |
| `at` | `string` | ISO timestamp from the injected clock |
| `actorUserId` | `string` | |
| `action` | `string` | free-form verb, e.g. `policy.update`, `user.suspend` |
| `target` | `string` | e.g. `org`, `user:42`, `acme.com` |
| `detail` | `Record<string, unknown>` | hashed as part of the entry |
| `prevHash` | `string` | previous entry's `hash`, or `GENESIS_HASH` |
| `hash` | `string` | `sha256Hex` of the other seven fields |

Invariants: chain starts at `GENESIS_HASH` ('0'×64, line 18); every entry's `hash` must equal `computeHash(entry)` and its `prevHash` must equal its predecessor's `hash` (`verifyChain`, 33–41). Any retroactive edit or deletion is detectable — but only **detectable**, not preventable (see §8).

### Alerts and NFRs

`AlertEvent`/`RoutedAlert` field tables follow the shapes at alert-center.ts:17–29; the fixed severity mapping is the invariant (37–41), plus `exportToWarehouse === true` unconditionally (57). The NFR module is stateless policy math; its constants (`DEFAULT_SLO`, delegate limits, propagation windows) are the domain facts.

---

## 3. Application logic

### Policy patch flow

`updatePolicy` (admin-service.ts:26–35) is guard → read (`getPolicy`, falling back to `DEFAULT_POLICY`) → `applyPolicyPatch` → store → audit. The re-parse inside `applyPolicyPatch` (policy.ts:23–25) means: a patch with an out-of-range value (e.g. `attachmentMaxBytes: -1`) throws a ZodError and nothing is written or audited; a patch with unknown keys is stripped by Zod; partial patches inherit every other field from `current`. The audit record captures the **patch**, not the resulting document (`{ patch }`, line 33), so the trail shows intent.

### Hash-chain audit (`computeHash` / `verifyChain`)

Appending (admin-service.ts:38–58) is a read-last-then-append sequence: `seq` and `prevHash` derive from `audit.last()`. `computeHash` (audit.ts:20–31) serializes the seven fields in a fixed literal order and SHA-256s the JSON — determinism comes from the object literal, not canonicalization, so **any future field added to `AuditEntry` must be added to the literal in the same position in every writer** or old chains stop verifying. `verifyChain` (33–41) enforces both linkage and content: `prevHash` mismatch catches deletion/reordering; hash recomputation catches edits (test admin-service.test.ts:28–37 mutates entry 0's `action` and expects `false`). `auditTrail` recomputes `intact` on every read (60–66) — the admin console renders it as the "Chain verified / Tampering detected" badge (`apps/admin-console/app/(admin)/audit/page.tsx:11–23`).

Concurrency note: `record` is not atomic — two concurrent `record` calls that both read the same `last()` would mint duplicate `seq`/`prevHash` values, and the second append would make the chain fail verification. Single-writer usage (one Next.js server action at a time in practice) is assumed.

### Alert routing

`routeAlert` (alert-center.ts:49–59): severity from the fixed kind table; owners from `ownersByKind` with `fallbackOwners` as the default; `emailAdmins` iff critical; warehouse export always. `buildAlertReport` aggregates counts (68–76). There is no application-service wrapper — the domain functions are consumed directly (the admin console dashboards import them straight from the package).

### NFR decisions

Pure functions consumed by dashboards/ops tooling: `computeErrorBudget` (99.9 % SLO ⇒ ~43.2 allowed minutes per 30-day window; `breached` on strict excess), `isHighlyAvailable` (≥2 × ≥2), `delegateLimitDecision` (recommend 40, hard-cap 1000; `requiresThirdPartyLayer` signals "you already maxed the platform limit"), `propagationWindow` (DNS 1 h typical / 72 h worst), `assertRegionAllowed` (throwing guard), `recommendedPollIntervalHours` (never faster than half the provider lag, floor 24 h).

---

## 4. Ports & adapters

Hexagonal but minimal: one outbound port file (`ports/outbound/stores.ts`) defining `Clock`, `PolicyStore` (scope-keyed), and `AuditStore` (append/list/last — deliberately no mutation surface), and a single in-memory adapter file (`adapters/outbound/in-memory.ts`). There is **no inbound adapter** — the service is consumed in-process (the admin console holds an `AdminControlPlane` instance in its composition root, `apps/admin-console/lib/platform.ts:92`). Unlike identity-directory there is no HTTP, DNS, or filesystem adapter, hence no SSRF/path-escape surface; the only external input is the policy patch, which Zod fully re-validates.

---

## 5. Persistence ("DB") schema

**In-memory only — deliberately and completely.** `InMemoryPolicyStore` is a `Map<string /* scope */, MailPolicy>` (in-memory.ts:5–13); `InMemoryAuditStore` is a growing `AuditEntry[]` (15–26). No file, no database, no adapter that survives a process restart exists anywhere in this service. Consequences:

- The mail policy resets to `DEFAULT_POLICY` on every boot of the admin console.
- The audit chain resets to empty on every boot — `seq` restarts at 1 from `GENESIS_HASH`.
- The append-only / tamper-evident guarantee is a **domain-layer** guarantee about entries the current process holds; it does not survive the process. (Contrast with identity-directory's `JsonKeyedStore`, which is the pattern a durable `FileAuditStore` would follow — atomic 0600 append + fail-loud reads.)

There is nothing else to document schema-wise: no files on disk, no shapes beyond the TypeScript interfaces above.

---

## 6. UI flow

Admin console (`apps/admin-console`), composed at `lib/platform.ts:92` (`admin: createAdminControlPlane()` — default in-memory wiring).

- **Policy page** — `/policy` renders the current policy and `PolicyForm` (`app/(admin)/policy/policy-form.tsx:5,16`), which submits the `updatePolicy` server action (`lib/actions.ts:449–463`). The action forwards exactly three knobs — `sendingMode`, `dmarcRejectEnforced`, `externalBannerEnabled` — as a patch to `platform.admin.updatePolicy(actor, …)`; attachment limits and retention currently ride on defaults. Errors surface as the form's message; success revalidates `/policy`.
- **Audit page** — `/audit` (`app/(admin)/audit/page.tsx:10–13`) calls `platform.admin.auditTrail(actor)` server-side (with a `.catch` fallback to an empty intact trail) and renders the entries table plus the integrity badge: `✓ Chain verified` (secondary) or `⚠ Tampering detected` (destructive) driven by `intact` (15–24).
- **Alert center / NFR surfaces** — the dashboard and security pages import the domain helpers (`buildAlertReport`, `severityFor`, error-budget math) directly for display; there is no dedicated mutation UI.
- **Webmail** does not read this service; the mobile app reaches nothing here (the gateway exposes no admin routes).

Audit entries currently originate from `updatePolicy` only; other admin actions (user create, domain verify) are performed against identity-directory and are **not** routed through `record` by the console (a gap worth knowing when reading the audit page).

---

## 7. Tests & enforced invariants

Run: `pnpm --filter @email-platform/admin-control-plane test:unit`.

| Test file | Invariants enforced |
| --- | --- |
| `admin-service.test.ts` | policy patch applies with validation and produces a `policy.update` audit entry (11–17); **least privilege** — plain user cannot update policy (19–24); hash chain verifies intact and **detects a single-field tamper** via `verifyChain` (27–38) |
| `alert-center.test.ts` | severity classification for all critical kinds + warning + info (13–18); critical routes to kind-owners, emails admins, always exports to warehouse (20–28); report counts (30–42) |
| `platform-nfr.test.ts` | error budget: 30 min OK / 60 min breached in a 30-day 99.9 % window (14–21); HA needs ≥2×≥2 (23–27); delegate limit boundary at 40 and third-party flag past the 1000 hard max (30–41); propagation windows (43–48); region allow/deny (50–55); poll cadence floor 24 h / half-lag (57–62) |

Uncovered (noted, not tested): concurrent `record` races; `getPolicy`'s open-read status; behaviour of `computeHash` if `AuditEntry` grows a field.

---

## 8. Risks / gaps

1. **In-memory audit despite append-only semantics** — the headline gap. SYS-WAM-005 promises a tamper-evident, append-only admin log, but there is no durable `AuditStore` adapter (in-memory.ts:15–26 is all there is): every restart erases the chain, which is indistinguishable *by design* from "nothing ever happened". The hash chain protects against in-process tampering only. A `FileAuditStore` following identity-directory's `JsonKeyedStore` discipline (atomic 0600, fail-loud reads) is the obvious next step.
2. **Policy resets on restart** — same cause, lower stakes: `updatePolicy` writes to a Map, so the console silently reverts to `DEFAULT_POLICY` after a redeploy. Because the defaults are safe (relay mode, DMARC enforced, banner on), this fails safe — but admin intent is lost without any signal.
3. **`record` is unguarded** (admin-service.ts:38): fine while it is an internal primitive behind guarded methods, but any future inbound adapter exposing it verbatim would allow unauthenticated log injection (spam, misleading `actorUserId` values). Guards belong at every future call surface.
4. **`computeHash` field-order coupling** (audit.ts:20–31): hashing a hand-built object literal means schema evolution is a chain-breaking change unless handled with versioning. No `version` field exists on `AuditEntry` today.
5. **Non-atomic append** — concurrent `record` calls can fork the chain (duplicate `seq`) and make an honest log verify as tampered. Harmless under the current single-writer composition; a real deployment behind concurrent requests needs an atomic append (or store-side sequencing).
6. **Audit coverage is thin**: only `policy.update` is recorded by the console today. Identity mutations (user create/suspend, domain verification, org changes) bypass the audit log entirely — the page's "append-only record of admin actions" caption promises more than the wiring delivers.
7. **`getPolicy` is an open read** (22–24): currently harmless (the policy is not secret), but worth an explicit decision if policy ever carries sensitive routing/relay detail.
