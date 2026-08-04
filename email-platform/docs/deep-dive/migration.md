# migration — Deep Dive

> Migration and integration governance: pilot-verified mailbox migrations with a hard cutover gate, folding third-party sending sources into the SPF/DKIM/DMARC auth stack, SMTP-relay restriction, and least-privilege OAuth-scope approval. Implements **CAP-INT** (Doc-1 §4.8); acceptance criteria **SYS-INT-001…004**.

All paths relative to `services/migration/`.

---

## 1. Source map

### `src/domain/`

**`src/domain/migration-job.ts` (59 lines)** — SYS-INT-001: migration method selection + pilot batch verification before cutover (1–3).
- `SourceSystem` (6): `'exchange' | 'imap' | 'gmail' | 'other'`. `MigrationScope` (8): `'email_only' | 'email_calendar_contacts'`. `JobState` (10): `planned → pilot → pilot_verified → running → completed | failed` (note: nothing currently sets `running` — see §8).
- `MigrationJob` (12–22): `id`, `source`, `scope`, `state`, `totalMailboxes`, `migrated`, `pilotMailboxes[]`, `verifiedPilot`, `cutoverAllowed`.
- `defaultScope(source)` (25–27): `exchange` ⇒ full `email_calendar_contacts`; everything else (notably IMAP) ⇒ `email_only` — "IMAP migrations move email only (Doc-1 §CAP-INT caveat)" (24).
- `startPilot(job, pilotMailboxes)` (29–32): rejects an empty pilot set with `ValidationError`; returns a **new** job (immutability throughout — every transition spreads into a fresh object).
- `PilotVerification` (34–38): `expectedMessages`, `importedMessages`, `checksumMatches`.
- `verifyPilot(job, result)` (41–53): only legal from `state === 'pilot'` (`ValidationError` otherwise, 42); passes only when `checksumMatches && expectedMessages > 0 && importedMessages === expectedMessages` (43–46) — exact-count equality, "no silent loss" (40); sets `state` to `pilot_verified` or `failed`, and both `verifiedPilot` and `cutoverAllowed` to the outcome (47–52).
- `canCutover(job)` (56–58): `cutoverAllowed && verifiedPilot` — the SYS-INT-001 gate (55).

**`src/domain/sending-sources.ts` (66 lines)** — SYS-INT-002: "every integrated sending source must be folded into the authentication stack (SPF include and/or DKIM), with DMARC alignment re-verified after each addition. 'Fold it in, or it gets quarantined.'" (1–5).
- `SendingSource` (7–17): `id`, `name`, optional `spfInclude` (an SPF include token, e.g. `include:relay.example.net`), optional `dkimSelector`, `fromDomain` (the RFC 5322.From domain).
- `AuthStackState` (19–23): `spfIncludes[]`, `dkimSelectors[]`, `orgDomain`.
- `FoldResult` (24–29): `ok`, `dmarcAligned`, `reasons[]`, `nextState`.
- `foldInSource(state, source)` (35–65): **dedupes** the SPF include and DKIM selector into copies of the arrays (37–45); computes `spfOk`/`dkimOk` = mere presence of the contribution (47–48); `domainAligned` = `fromDomain === orgDomain` or a subdomain of it (`endsWith('.' + orgDomain)`, 49–50); accumulates machine-readable `reasons` (`source-contributes-no-spf-or-dkim`, `from-domain-not-aligned-with-org-domain`, `dmarc-alignment-would-fail`, 52–57); **`dmarcAligned = domainAligned && (spfOk || dkimOk)`** (55–56) — DMARC passes when at least one aligned mechanism authenticates; returns `ok = dmarcAligned` with `nextState` carrying the (deduped) additions regardless (59–64) — the caller decides whether to adopt it.

**`src/domain/relay-and-scopes.ts` (48 lines)** — SYS-INT-003 + SYS-INT-004 (1–4).
- `RelayPolicy` (6–9): `allowedIps[]`, `requireAuth`. `RelayAttempt` (11–14): `ip`, `authenticated`.
- `relayAllowed(policy, attempt)` (16–20): auth required and absent ⇒ deny; non-empty allowlist and IP not on it ⇒ deny; otherwise allow. An **empty** `allowedIps` list means "no IP restriction" (only the auth rule applies).
- `RESTRICTED_SCOPES` (23–28): `mail.read.all`, `mail.send.all`, `directory.write`, `admin.all` — "subject to approval governance" (22).
- `ScopeRequest` (30–34): `integration`, `scopes[]`, `approvedRestricted[]`. `ScopeDecision` (36–39).
- `evaluateScopes(request)` (42–47): blocked = requested scopes that are restricted **and** not explicitly approved; `granted` iff none blocked. Least-privilege: unrestricted scopes always pass; restricted ones need a per-scope approval.

### `src/application/`

**`src/application/migration-service.ts` (113 lines)** — stateful orchestrator over the pure domain.
- `IdGenerator` (25–27) and `MigrationDeps` (29–33: `ids`, `authStack` seed, `relayPolicy`). Note: **no ports/ directory exists in this service** — these interfaces live inline (see §4).
- `MigrationService` (35–112) holds `jobs = new Map<string, MigrationJob>()` (36) and a mutable `authStack` copy (37, 40).
- `planJob(source, totalMailboxes)` (44–58): mints `mig-<n>`, applies `defaultScope`, state `planned`, zero progress, gate closed.
- `startPilot(jobId, mailboxes)` (60–64) / `verifyPilot(jobId, result)` (66–70): thin wrappers — `require(jobId)` then the domain transition, then re-`set` the map.
- `cutover(jobId)` (72–84): checks `canCutover`; **failure throws `NotFoundError('cutover blocked: pilot not verified')`** (74–76) — a precondition failure wearing a not-found type (see §8); success completes the job with `migrated = totalMailboxes` (77–82).
- `foldSendingSource(source)` (87–91): runs `foldInSource` against the held stack and **adopts `nextState` only when `result.ok`** — a misaligned source never contaminates the recorded auth stack. `authStackState()` (93–95) exposes it.
- `checkRelay(attempt)` (98–100) and `authorizeScopes(request)` (103–105): stateless pass-throughs to the domain over the injected policy.
- `require(id)` (107–111): map lookup or `NotFoundError('migration job <id> not found')` — the legitimate use of the type.

### Composition root

**`src/index.ts` (38 lines)** — re-exports all three domain modules + the service (1–4); private `SequentialIds` (`<prefix>-<n>`, 14–20); `createMigration(overrides)` (22–37) with defaults: `authStack = { orgDomain: 'acme.com', spfIncludes: [], dkimSelectors: ['default'] }` (23–27) and `relayPolicy = { allowedIps: [], requireAuth: true }` (28–31).

### `tests/unit/`

`migration.test.ts` (81 lines). Support: `package.json`, `tsconfig.json`, `vitest.config.ts`, `README.md`.

---

## 2. Domain model

### MigrationJob (`src/domain/migration-job.ts:12–22`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | `mig-<n>` from the id generator |
| `source` | `'exchange' \| 'imap' \| 'gmail' \| 'other'` | drives the default scope |
| `scope` | `'email_only' \| 'email_calendar_contacts'` | Exchange gets the full scope; IMAP et al. email-only |
| `state` | `JobState` | `planned → pilot → pilot_verified → completed`, or `failed`; `running` is declared but unreachable today |
| `totalMailboxes` | `number` | |
| `migrated` | `number` | 0 until cutover, then set to `totalMailboxes` |
| `pilotMailboxes` | `string[]` | non-empty once piloting |
| `verifiedPilot` | `boolean` | set by `verifyPilot` |
| `cutoverAllowed` | `boolean` | set by `verifyPilot`; both must be true to cut over |

Invariants: pilot needs ≥1 mailbox (29–31); verification only from `pilot` state (42); verification demands checksum match **and** exact message-count equality with a positive expectation (43–46); cutover blocked until a verified pilot (56–58, enforced again in the service at 74–76). All transitions produce new objects — no mutation.

### AuthStackState / SendingSource (`src/domain/sending-sources.ts:7–29`)

| AuthStackState field | Type | Notes |
| --- | --- | --- |
| `spfIncludes` | `string[]` | deduped include tokens |
| `dkimSelectors` | `string[]` | deduped selectors |
| `orgDomain` | `string` | alignment anchor |

Invariant: a fold is `ok` only when `dmarcAligned`, i.e. the From-domain is the org domain (or subdomain) **and** the source contributes SPF or DKIM (55–56); the service only adopts `ok` folds (migration-service.ts:89).

### RelayPolicy / ScopeRequest (`src/domain/relay-and-scopes.ts`)

`RelayPolicy` invariants: `requireAuth` denies unauthenticated attempts outright; a non-empty `allowedIps` acts as a strict allowlist (16–20). Scope invariant: every scope in `RESTRICTED_SCOPES` must appear in `approvedRestricted` to be granted (42–47).

This service has no organisations/users of its own — no multi-org model applies here (that lives in identity-directory; the org identity this service sees is just the `orgDomain` string in the auth stack).

---

## 3. Application logic

### Pilot → cutover pipeline

`planJob` → `startPilot` → `verifyPilot` → `cutover` (migration-service.ts:44–84), each step a pure-domain transition wrapped in `require`/map-set. The safety property is concentrated in `verifyPilot` (migration-job.ts:41–53): a pilot passes only on `checksumMatches && expectedMessages > 0 && importedMessages === expectedMessages` — an off-by-20 import (`480/500`) fails the whole pilot rather than being rounded up (test migration.test.ts:13–20). A failed pilot is not terminal: `startPilot` can re-run from the `failed` state — the domain re-enters `pilot` and a subsequent good verification re-opens the gate (test 21–28; note `startPilot` does not check the current state, only the mailbox list). `cutover` re-checks `canCutover` and completes the job atomically (`state: 'completed'`, `migrated: totalMailboxes`).

### `foldInSource` semantics

The fold answers "if we add this sender, does our DMARC posture survive?" — presence-based, not DNS-based: `spfOk`/`dkimOk` mean the source *declares* a mechanism, and `domainAligned` compares strings; nothing queries real DNS here (that grading lives in identity-directory's `dns-records.ts`). The result's `reasons[]` is a machine-readable explanation contract (`dmarc-alignment-would-fail`, etc.). The service adopts the deduped `nextState` only on success (migration-service.ts:87–91), so the recorded auth stack only ever contains aligned senders — "fold it in, or it gets quarantined."

### Relay + scopes

`checkRelay` and `authorizeScopes` are stateless policy evaluations against injected configuration; the defaults in `createMigration` (auth required, no IP allowlist, `acme.com` org) are dev-friendly stand-ins, not production posture.

---

## 4. Ports & adapters

**This service diverges from the repo's uniform hexagonal claim: there is no `src/ports/` and no `src/adapters/` directory at all.** The only injection points are the inline `IdGenerator`/`MigrationDeps` interfaces (migration-service.ts:25–33), and the only "adapter" is the private `SequentialIds` in the composition root (index.ts:14–20). Missing versus its siblings:

- **No `Clock` port** — jobs carry no timestamps at all (`MigrationJob` has no `createdAt`/`verifiedAt`), so nothing needs one yet; adding history will force the port in.
- **No repository port** — `jobs` is a hard-coded private `Map` (36) and `authStack` a private field (37), so persistence cannot be swapped in without refactoring the service (contrast identity-directory, where the same class runs on files or memory by injection).
- **No inbound adapter** — consumed in-process only.

There is consequently no I/O surface (no HTTP, DNS, or filesystem), and no SSRF/path concerns.

---

## 5. Persistence ("DB") schema

**In-memory only — there is no persistence of any kind.** Job state lives in `MigrationService`'s private `Map<string, MigrationJob>` (migration-service.ts:36) and the folded auth stack in a private field (37); both vanish on process exit, and the `SequentialIds` counter resets, so ids like `mig-1` are reused across restarts. No files on disk, no shapes beyond the TypeScript interfaces in §2. Any real deployment running long migrations across restarts/deploys needs a repository port + durable adapter first (the `JsonKeyedStore` pattern in identity-directory's `file-store.ts` is the house style: atomic 0600 writes, mtime-aware reload, fail-loud reads).

---

## 6. UI flow

**None today.** The admin console does not compose `createMigration` (`apps/admin-console/lib/platform.ts` wires identity, admin, security, inbound, compliance, deliverability, reputation — no migration), no page or server action references the package, webmail does not import it, and the mobile app has no route to it. The service is a complete, tested domain waiting for a surface — a future `/migration` admin page would follow the established pattern: server actions calling `platform.migration.planJob / startPilot / verifyPilot / cutover`, with the `reasons[]` array from `foldSendingSource` rendered as human guidance. The api-gateway likewise exposes no migration endpoints (its only routes are `/health` and `/whoami`).

---

## 7. Tests & enforced invariants

Run: `pnpm --filter @email-platform/migration test:unit`. One file, `tests/unit/migration.test.ts`:

| Suite | Invariants enforced |
| --- | --- |
| pilot + cutover (SYS-INT-001) (4–30) | IMAP defaults to `email_only` (7–8); cutover throws before verification (11–12); **mismatched counts (480/500) fail the pilot** (14–20); a re-run pilot with matching counts reaches `pilot_verified` and unlocks cutover to `completed` (21–28) |
| auth-stack folding (SYS-INT-002) (32–56) | a source with no SPF/DKIM and a foreign From-domain is rejected with `dmarc-alignment-would-fail` (33–42); an aligned source is accepted and its SPF include lands in the service's stack (44–55) |
| relay restriction (SYS-INT-003) (58–65) | allow authenticated+allowlisted; deny unauthenticated; deny unknown IP |
| least-privilege scopes (SYS-INT-004) (67–80) | unrestricted `mail.read` granted; unapproved `mail.send.all` blocked and named in `blockedScopes` |

Untested (noted): `startPilot` from arbitrary states (e.g. after `completed`); the unreachable `running` state; scope approval where `approvedRestricted` contains the scope; `evaluateScopes` with duplicate scopes; cutover error **type** (tests use bare `toThrow()`, which is why the NotFoundError smell survives).

---

## 8. Risks / gaps

1. **`NotFoundError` for a precondition failure** (migration-service.ts:74–76): `cutover` on an existing-but-unverified job throws `NotFoundError('cutover blocked: pilot not verified')`. The job *was* found; the correct type is a conflict/validation error (`ConflictError` exists in `@email-platform/domain-core` and is what identity-directory uses for exactly this shape). Any future HTTP mapping would mislabel this 404 instead of 409/422, and callers cannot distinguish "no such job" from "not ready" by type. The unit test's bare `toThrow()` (migration.test.ts:12) is what lets this persist.
2. **No ports, no persistence** — see §4/§5: state-holding service with a hard-coded `Map`, no repository or clock port, sequential ids that reset per process. Fine for the current in-process, UI-less status; a blocker for real migrations, which are long-running by nature.
3. **Unreachable `running` state** (migration-job.ts:10): `cutover` jumps `pilot_verified → completed` directly; nothing models the actual bulk-copy phase, progress updates, or partial failure. `migrated` teleports from 0 to `totalMailboxes` (migration-service.ts:77–81).
4. **`startPilot` ignores current state**: a `completed` (or `pilot_verified`) job can be thrown back into `pilot`, silently clearing an earned gate on the next `verifyPilot`. Intended for retry-after-`failed`, but unguarded for the other states.
5. **Fold alignment is string-level**: `foldInSource` trusts the caller's declared `spfInclude`/`dkimSelector`/`fromDomain` and never checks DNS reality — by design (purity), but the gap between "recorded aligned" and "actually publishes" belongs to identity-directory's graders, and nothing currently connects them.
6. **No actor/permission model**: unlike identity-directory and admin-control-plane, no method takes an `Actor` and nothing calls `can()` — governance decisions (scope approval!) are unauthenticated at the service boundary and un-audited (no `record` integration with admin-control-plane).
7. **No surface**: the capability is invisible to operators (no console page, no gateway route) — SYS-INT-001…004 are enforced in code that nothing in production currently invokes.
