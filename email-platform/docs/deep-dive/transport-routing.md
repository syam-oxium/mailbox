# transport-routing — Deep Dive

> Recipient routing: classify each recipient as local / relay / remote(direct-MX) / invalid, split a recipient list into delivery groups, and resolve unknown local recipients against a catch-all/reject policy. README labels it **CAP-TRN** (§4.2) with acceptance criteria **SYS-TRN-001…004**; the code comments self-identify as **CAP-RTE / SYS-RTE-001** (`src/domain/routing.ts:3`, `src/application/router.ts:9`) — a tag mismatch documented in §8.5. Package: `@email-platform/transport-routing`, at `services/transport-routing/`.

This is the smallest of the four core-mail services (95 lines of src total). It is **pure functions only — no ports, no adapters, no service class, no I/O** — and nothing in the running product imports it (grep-verified: the only importers outside the package are its own unit test and `tests/acceptance/src/transport-routing.test.ts`). See §6.

---

## 1. Source map

All paths relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/transport-routing/`.

### `src/domain/routing.ts` (74 lines) — the whole domain

| Lines | Item | Account |
| --- | --- | --- |
| 1 | import | `EmailAddress` from `@email-platform/domain-core` — the only dependency. Its `parse` (see `packages/domain-core/src/email-address.ts:16–35`) enforces length ≤254, no CR/LF/NUL (header-injection guard), a non-empty local part ≤64 chars, and a valid `DomainName` — this is what makes a recipient `invalid` here. |
| 4 | `RouteKind` | `'local' \| 'relay' \| 'remote' \| 'invalid'`. |
| 6–10 | `RouteDecision` | `{address, kind, target?}` — `target` is the relay host for `relay`, `mx:<domain>` for `remote`, absent for `local`/`invalid`. |
| 12–21 | `RoutingTable` | The deployment's routing config: `localDomains: Set<string>` (domains hosted here → local mailboxes), `relays: Map<domain, relayHost>` (per-domain smart-host overrides), `defaultMode: 'relay' \| 'direct'`, `defaultRelay?` (global smart-host used when `defaultMode === 'relay'`). |
| 27–32 | `LocalRecipientPolicy` | SYS-TRN-003 policy for local-domain recipients without a provisioned mailbox: `knownMailboxes: Set<string>` (lower-cased full addresses), `unknownPolicy: 'reject' \| 'catch-all'`, `catchAll?` (the catch-all mailbox address). |
| 34–40 | `LocalDeliveryDecision` | `{address, deliverTo: string \| null, rejected, reason?: 'unknown-recipient'}`. |
| 46–58 | `resolveLocalRecipient(address, policy)` | Normalizes (trim + lowercase, 50). Known mailbox → deliver to the normalized self (51–53). Unknown + policy `catch-all` **and** a `catchAll` configured → deliver to the lower-cased catch-all (54–56). Otherwise → `{deliverTo: null, rejected: true, reason: 'unknown-recipient'}` (57) — note a `catch-all` policy with no `catchAll` address configured also falls through to reject. **Implemented and acceptance-tested, but never called by `planRouting` or any production code — the SYS-TRN-003 wiring gap, §8.1.** |
| 60–74 | `classifyRecipient(address, table)` | 1. `EmailAddress.parse` failure → `invalid` (61–62). 2. Lower-cased domain ∈ `localDomains` → `local` (65). 3. Per-domain relay override → `relay` with that target (67–68). 4. `defaultMode === 'relay'` with a `defaultRelay` → `relay` to the global smart-host (70–72). 5. Else → `remote` with `target: 'mx:<domain>'` (direct-to-MX, 73). Precedence is therefore local > per-domain relay > global relay > direct MX. A `defaultMode: 'relay'` table **missing** `defaultRelay` silently degrades to direct MX (§8.4). |

### `src/application/router.ts` (19 lines) — the only "application" logic

| Lines | Item | Account |
| --- | --- | --- |
| 3–7 | `RoutingPlan` | `{local, outbound, invalid}` — three `RouteDecision[]` buckets. |
| 10–19 | `planRouting(recipients, table)` | Classifies each recipient and buckets it: `local` → `plan.local`, `invalid` → `plan.invalid`, and **both** `relay` and `remote` → `plan.outbound` (13–17). This is the split/dual-delivery primitive (SYS-TRN-004): one submission fans out into local filing + outbound transport. It performs **no deduplication** (a repeated recipient appears twice) and **never consults `resolveLocalRecipient`** — local decisions stop at the domain level (§8.1). |

### `src/index.ts` (2 lines)

`export * from './domain/routing'; export * from './application/router';` — the complete public surface.

### Tests

- `tests/unit/routing.test.ts` (36 lines) — in-package unit test of `planRouting`.
- `tests/acceptance/src/transport-routing.test.ts` (51 lines, repo-level) — acceptance coverage of `resolveLocalRecipient` (SYS-TRN-003) and split routing (SYS-TRN-004).

See §7.

### Other files

`README.md` — CAP-TRN §4.2, SYS-TRN-001…004, plus the standard hexagonal-architecture boilerplate which **does not match this package** (it advertises `src/ports` and `src/adapters` directories that do not exist — §8.5). `package.json` / `tsconfig.json` / `vitest.config.ts` — standard.

---

## 2. Domain model

All types are value objects; there are no entities and no invariant-enforcing constructors — validity is established per call.

### RoutingTable (`routing.ts:12–21`)

| Field | Type | Invariant / meaning |
| --- | --- | --- |
| `localDomains` | `Set<string>` | Hosted domains. **Callers must supply lower-cased entries** — `classifyRecipient` lowercases the parsed domain before the `has` check (64–65) but never normalizes the set itself. |
| `relays` | `Map<string,string>` | Per-domain smart-host overrides; same lower-case expectation on keys. |
| `defaultMode` | `'relay' \| 'direct'` | Global sending posture. |
| `defaultRelay?` | `string` | Global smart-host; only consulted when `defaultMode === 'relay'`. |

### RouteDecision (`routing.ts:6–10`)

| Field | Type | Meaning |
| --- | --- | --- |
| `address` | `string` | The original (un-normalized) recipient string. |
| `kind` | `RouteKind` | `local` / `relay` / `remote` / `invalid`. |
| `target?` | `string` | Relay host (`relay`) or `mx:<domain>` (`remote`); undefined otherwise. |

### LocalRecipientPolicy / LocalDeliveryDecision (`routing.ts:27–40`)

| Field | Type | Invariant |
| --- | --- | --- |
| `knownMailboxes` | `Set<string>` | Lower-cased **full addresses** (documented at 29). |
| `unknownPolicy` | `'reject' \| 'catch-all'` | What to do with unknown local recipients. |
| `catchAll?` | `string` | Required in practice for `catch-all` to take effect (54). |
| `deliverTo` | `string \| null` | Normalized delivery mailbox, or `null` when rejected. |
| `rejected` / `reason?` | `boolean` / `'unknown-recipient'` | The only rejection reason that exists. |

### RoutingPlan (`router.ts:3–7`)

`local[]` (file into hosted mailboxes), `outbound[]` (hand to transport — both smart-host relay and direct-MX decisions), `invalid[]` (reject at submission time).

---

## 3. Application logic

Only three public functions; all pure and synchronous.

### `classifyRecipient(address, table)` — routing.ts:60–74
Algorithm and precedence as tabled in §1. Edge cases:
- Parse failure of any kind (empty, `bad-address`, `nope@@bad`, control chars, >254 chars) → `invalid` with no target.
- Case-insensitivity is one-sided: the *recipient's* domain is lowercased; table contents are trusted to already be lower-case.
- `defaultMode: 'relay'` without `defaultRelay` falls through to `remote`/direct-MX rather than erroring (70–73).
- The `local` decision does not check the mailbox exists — that is `resolveLocalRecipient`'s job, which nothing calls in sequence (§8.1).

### `planRouting(recipients, table)` — router.ts:10–19
Single pass, order-preserving within each bucket, no dedupe, no async. `relay` and `remote` are deliberately merged into one `outbound` bucket — downstream transport is expected to read `decision.target` to distinguish smart-host vs direct-MX.

### `resolveLocalRecipient(address, policy)` — routing.ts:46–58
Normalize → known → catch-all → reject, as tabled in §1. Edge cases: normalization means `Ada@ACME.example` matches a known `ada@acme.example` and the returned `deliverTo` is the normalized form; the catch-all address itself is lower-cased on the way out (55); a mis-configured `catch-all` policy without `catchAll` rejects rather than throwing.

There is deliberately no service class: the intended use is `planRouting(...)` at a submission/ingest boundary, then `resolveLocalRecipient(...)` per `plan.local` entry — a composition that exists nowhere in the codebase today.

---

## 4. Ports & adapters

**None.** This package has no `src/ports/` and no `src/adapters/` directory; the domain is closed over plain data (`Set`/`Map`) supplied by the caller, and there is no I/O to abstract. The README's hexagonal boilerplate (ports/adapters/dependency-cruiser text at `README.md:23–33`) is template inheritance, not a description of this package (§8.5).

Consequences worth noting:
- There is no `RoutingTablePort`/config-loader — every caller must construct the `RoutingTable` itself (from env, the identity-directory domains store, or config). No such constructor exists in the repo.
- There are no in-memory fakes to compose because the real functions are already side-effect-free and deterministic.

---

## 5. Persistence ("DB") schema

**This platform has no database — and this service has no persistence of any kind, not even an in-memory adapter.** No store file, no env var, no keying, no write semantics: the `RoutingTable` and `LocalRecipientPolicy` are ephemeral caller-supplied values, alive only for the duration of a function call.

Where the equivalent *data* actually lives in the running product:

- **Hosted domains** (what `localDomains` would contain) live in the identity-directory domains store (`DOMAIN_STORE_PATH`, written by the admin console, read by webmail for DKIM at `apps/webmail/lib/platform.ts:279–293`).
- **Known mailboxes** (what `knownMailboxes` would contain) are the provisioned active users in the identity store (`IDENTITY_STORE_DIR/users.json`), which the inbound route queries directly (`apps/webmail/app/api/inbound/route.ts:100–103`).
- **Relay/smart-host choice** is Postfix configuration plus `SMTP_HOST` env (`deploy/compose/docker-compose.prod.yml:25`).

None of those stores flow through this package. Production vs tests: there is no production composition; both test suites build tables/policies inline.

---

## 6. UI flow — where this service is (NOT) wired

**`@email-platform/transport-routing` has zero production importers.** Grep across `apps/`, `services/`, `packages/` finds only its own sources/tests and `tests/acceptance/src/transport-routing.test.ts`. No route, server component, server action, or daemon calls `planRouting`, `classifyRecipient`, or `resolveLocalRecipient`.

What performs each of its responsibilities in the real system instead:

| Responsibility (spec) | Real implementation |
| --- | --- |
| Local-vs-outbound split (SYS-TRN-001/004) | Implicit in topology, not computed: outbound mail always goes `MailboxService.sendComposed/reply → SmtpRelayOutbound → Postfix` (`apps/webmail/lib/platform.ts:477`, `services/mailbox/src/adapters/outbound/smtp-relay.ts`); Postfix decides relay-vs-MX. Inbound mail always arrives via the inbound-security daemon on :25 → POST `/api/inbound`. A locally-addressed send is NOT short-circuited into the recipient's mailbox file — it round-trips through Postfix and back in through the daemon. |
| Known-mailbox gate for local delivery | Re-implemented inline in the inbound route: recipients are filtered against provisioned **active** users and non-matches are dropped with a warn log + `inbound_dropped_total` metric (`apps/webmail/app/api/inbound/route.ts:100–110, 126–138`). |
| Catch-all for unknown local recipients (SYS-TRN-003) | **Nothing.** The inbound route's only policy is drop (it never consults `resolveLocalRecipient`, and there is no catch-all configuration surface anywhere). Since the wire already answered 250 before the drop, unknown-recipient mail is silently destroyed — the exact failure mode `resolveLocalRecipient` exists to prevent. This is the operationally observed behavior behind past "mail not received" incidents (unprovisioned recipients drop silently). |
| Per-domain smart-host overrides | Not implemented anywhere; Postfix uses its own transport maps if configured out-of-band. |

So the honest summary for a reader: **this package is the specified routing model; the deployed routing is Postfix + an inline active-user filter.** Wiring `resolveLocalRecipient` into `/api/inbound` (with `unknownPolicy`/`catchAll` sourced from org or domain settings) is the smallest change that would close the gap.

---

## 7. Tests & enforced invariants

| Test file | Invariants locked in |
| --- | --- |
| `tests/unit/routing.test.ts` (36) | With a table hosting `acme.com`, a per-domain relay for `partner.com`, and `defaultMode: 'relay'` + `smart-host.example`: one `planRouting` call buckets `alice@acme.com` → local, `bad-address` → invalid, `pat@partner.com` → outbound `{kind:'relay', target:'relay.partner.example'}` (per-domain override wins), `sam@external.net` → outbound `{kind:'relay', target:'smart-host.example'}` (global default) (12–25). With `defaultMode: 'direct'` and no relays, an external recipient becomes `{kind:'remote', target:'mx:external.net'}` (27–35). Together these pin the full precedence chain of `classifyRecipient`. |
| `tests/acceptance/src/transport-routing.test.ts` (51) | **SYS-TRN-003** (16–40): a known mailbox delivers to itself; unknown + `reject` policy → `{deliverTo: null, rejected: true, reason: 'unknown-recipient'}`; unknown + `catch-all` policy → delivered to the configured catch-all. **SYS-TRN-004** (43–50): `planRouting` cleanly separates local / outbound / invalid (including the double-`@` malformed address). Note: this *does* test the catch-all function (the earlier internal dossier's "no test" note is stale) — what remains untested is any end-to-end path, because none exists. |

Traceability (`docs/traceability/matrix.yaml:837–860`): SYS-TRN-001 → unit test + routing.ts; SYS-TRN-002 → `tests/e2e/src/flows.test.ts`; SYS-TRN-003/004 → the acceptance test + routing.ts/router.ts. All marked `done` — accurate for the *model*, misleading for the *product* (§8.1).

---

## 8. Risks, gaps, TODOs

1. **SYS-TRN-003 catch-all is implemented but NOT wired** — the headline gap. `resolveLocalRecipient` (routing.ts:46–58) has no caller outside tests; `planRouting` never invokes it; and the production inbound path (`apps/webmail/app/api/inbound/route.ts:100–110`) implements drop-only semantics with no catch-all option. Because the SMTP transaction has already been accepted when the drop happens, unknown-recipient mail is silently destroyed (route comment 128–131 acknowledges this as "mail destruction"). Fix path: consult `resolveLocalRecipient` (policy from org/domain settings) in the inbound route before dropping, delivering to a catch-all mailbox when configured.
2. **The whole package is dead code in the deployed system** (§6): routing decisions are made by Postfix and the inline user filter. Any spec change validated only against these tests will not change runtime behavior.
3. **Case-normalization is asymmetric:** `classifyRecipient` lowercases the recipient's domain but trusts `localDomains`/`relays` keys to be pre-lowercased (64–68); `resolveLocalRecipient` likewise documents-but-cannot-enforce lower-cased `knownMailboxes` (29). A future caller building tables from raw config strings will get silent misses on mixed-case entries. Cheap hardening: normalize inside the constructor of a small `RoutingTable` factory (which doesn't exist yet).
4. **Silent degradation on misconfiguration:** `defaultMode: 'relay'` with `defaultRelay` unset falls through to direct MX (70–73) instead of failing loudly; a `catch-all` policy without `catchAll` silently becomes reject (54–57). Both are footguns for the eventual integrator.
5. **README/tag mismatches:** README says CAP-TRN §4.2 with SYS-TRN-001…004; the code self-labels CAP-RTE / SYS-RTE-001 (routing.ts:3, router.ts:9) — an id family that appears nowhere in `docs/traceability/matrix.yaml`. The README's architecture section also claims `src/ports` + `src/adapters` + in-memory fakes that don't exist in this package. Align the comments (or the README) with the SYS-TRN-* family the matrix actually tracks.
6. **No dedupe / aggregation in `planRouting`:** duplicate recipients produce duplicate decisions; there is no grouping of outbound decisions by target (a real transport hand-off would want one connection per relay/MX, not one per recipient). Minor, but part of the unfinished integration story.
7. **`invalid` decisions carry no diagnostic** — `EmailAddress.parse`'s specific `ValidationError` message is discarded (61–62), so a future submission surface could not tell a user *why* the address was rejected without re-parsing.
