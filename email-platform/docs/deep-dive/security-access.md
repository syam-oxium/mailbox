# security-access — Deep Dive

> The org-wide security-policy brain: two-step verification policy, DLP content scanning, protocol access governance (OAuth-only), context-aware access, client-side-encryption and TLS/MTA-STS posture — all evaluated as pure functions over a single `SecurityConfig` aggregate. Implements **CAP-SEC** (spec §4.5), acceptance criteria **SYS-SEC-001…007**. A library service (no daemon, no network surface of its own); consumed in-process by the admin console. Architecture: **SYS-ARCH-002** (contracts-only, no shared DB), **SYS-ARCH-003 / SYS-ENG-001** (hexagonal, dependency-cruiser-enforced).

All paths relative to `services/security-access/` unless absolute.

---

## 1. Source map

Eight source files + one test file. The domain layer is four pure policy modules; the application layer is one thin service over a single-document config store.

### 1.1 `src/domain/two-step.ts` (75 lines) — SYS-SEC-001

| Lines | Content |
| --- | --- |
| 1–6 | Header: 2SV enforced for all users; admins must use phishing-resistant methods; **SMS is excluded from satisfying enforcement**. |
| 8–10 | `AuthMethod = 'password' \| 'totp' \| 'sms' \| 'passkey' \| 'security_key'`; `UserRole = 'admin' \| 'super_admin' \| 'member'`. |
| 12–17 | `PHISHING_RESISTANT: readonly AuthMethod[] = ['passkey', 'security_key']` (FIDO2/WebAuthn) + `isPhishingResistant`. |
| 19–22 | `isSecondFactor` — `totp`, `passkey`, `security_key` only. **`sms` and `password` never count** (:21). |
| 24–37 | `TwoStepPolicy { enforced, adminRequirePhishingResistant, allowSms }`; `DEFAULT_TWO_STEP_POLICY = { enforced: true, adminRequirePhishingResistant: true, allowSms: false }` (:33–37). |
| 39–47 | `TwoStepEnrollment { role, methods[] }`; `TwoStepDecision { compliant, reasons[] }`. |
| 49 | `isAdmin` — `admin` or `super_admin`. |
| 51–75 | **`evaluateTwoStep(policy, user)`**: unenforced policy short-circuits compliant with reason `'2sv-not-enforced'` (:54–56); no valid second factor → `'no-valid-second-factor'` (:58–61); SMS enrolled while disallowed *and* no other factor → additional reason `'sms-not-accepted-as-enforcement-factor'` (:63–65); admins without a phishing-resistant method → `'admin-requires-phishing-resistant-method'` (:67–72). **`compliant === (reasons.length === 0)`** (:74). |

### 1.2 `src/domain/dlp.ts` (112 lines) — SYS-SEC-004

| Lines | Content |
| --- | --- |
| 1–6 | Header: content scanning for sensitive data classes with graduated actions. |
| 8–10 | `DlpAction = 'allow' \| 'warn' \| 'quarantine' \| 'block'`; `DataClass = 'credit_card' \| 'ssn' \| 'iban' \| 'secret_keyword'`. |
| 12–21 | `SEVERITY` map — allow 0 < warn 1 < quarantine 2 < block 3; `moreSevere(a, b)` max-fold operator (:19–21). |
| 23–43 | `DlpRule { id, name, dataClass, action, keywords? }`; `DlpMatch { ruleId, dataClass, action, sample }` — `sample` documented "Redacted excerpt (never the full secret)" (:33–39); `DlpResult { action, matches[] }`. |
| 45–60 | **Real Luhn validation** `luhnValid(digits)` — right-to-left doubling with mod-10 check; rejects any non-digit char (:52). |
| 62–65 | `redact(value)` — all but the last 4 chars replaced with `•` (:63–64). |
| 67–69 | Detection regexes: `CARD_RE = /\b(?:\d[ -]?){13,19}\b/g` (candidate card sequences with spaces/dashes), `SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g`, `IBAN_RE = /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g`. |
| 71–92 | `detect(dataClass, content, rule)` — credit cards: regex candidates stripped of separators, kept only when 13–19 digits **and Luhn-valid** (:73–79); SSN/IBAN: raw regex matches (:81–84); `secret_keyword`: case-insensitive substring over `rule.keywords` (:85–88). |
| 94–112 | **`scanDlp(content, rules)`** — for each rule × each detection hit, push a redacted `DlpMatch` and escalate `action = moreSevere(action, rule.action)` (:99–108). Result action is the most severe across all matches. |

### 1.3 `src/domain/access-governance.ts` (53 lines) — SYS-SEC-003 / SYS-SEC-005

| Lines | Content |
| --- | --- |
| 1–4 | Header: protocol access governance (OAuth-only; legacy password disabled) + context-aware access (posture-based, monitor → active). |
| 6–18 | `ProtocolAuthMode = 'oauth' \| 'password' \| 'disabled'`; `ProtocolAccessPolicy { imap, pop, smtp }`; `OAUTH_ONLY_POLICY` — all three `'oauth'` (:14–18). |
| 20–23 | **`legacyPasswordDisabled(policy)`** — true iff none of imap/pop/smtp is `'password'` (SYS-SEC-003 check). `disabled` also passes. |
| 25–39 | `DevicePosture = 'managed' \| 'compliant' \| 'trusted_network' \| 'unmanaged'`; `CaaMode = 'off' \| 'monitor' \| 'active'`; `ContextAwareAccessPolicy { mode, allowedPostures[] }`; `AccessDecision = 'allow' \| 'monitor_allow' \| 'deny'`; `AccessContext { posture }`. |
| 41–53 | **`evaluateContextAccess(policy, ctx)`** — `off` → always `allow` (:49); `monitor` → conforming posture `allow`, non-conforming **`monitor_allow`** ("never blocked but flagged", :51); `active` → conforming `allow`, else **`deny`** (:52). |

### 1.4 `src/domain/transport-security.ts` (64 lines) — SYS-SEC-002 / SYS-SEC-006 / SYS-SEC-007

| Lines | Content |
| --- | --- |
| 7–20 | `SafetySettings { spoofingBanners, attachmentSafety, unauthenticatedActions }` (SYS-SEC-002 anti-spoofing controls); `DEFAULT_SAFETY` — all three `true` (:16–20). |
| 22–33 | `CseRequirement = 'not_required' \| 'required'`; `CsePolicy { requirement, kmsKeyId? }` — kmsKeyId is an *external* KMS reference, required when requirement is `required`; `CseStatus { satisfied, reason }`. |
| 35–44 | **`evaluateCse(policy)`** (SYS-SEC-006): `not_required` → satisfied/`'documented-not-required'` (:37–39); `required` without `kmsKeyId` → **unsatisfied/`'cse-required-but-no-kms-key'`** (:40–42); else satisfied/`'cse-active'` (:43). |
| 46–56 | `TlsPolicy { requireTls, mtaStsMode: 'none' \| 'testing' \| 'enforce' }`; `TlsStatus { compliant, reasons[] }`. |
| 58–64 | **`evaluateTls(policy)`** (SYS-SEC-007): reasons `'tls-not-required'` when `!requireTls` (:61) and `'mta-sts-not-enforced'` whenever mode ≠ `enforce` (:62 — `testing` does **not** count). `compliant === (reasons.length === 0)` (:63). |

### 1.5 `src/application/security-service.ts` (66 lines)

| Lines | Content |
| --- | --- |
| 1–10 | Imports of the four domain evaluators + store types. |
| 12–14 | `SecurityDeps { store: SecurityConfigStore }` — the only dependency. |
| 16–22 | `SecurityPosture { legacyPasswordDisabled, cse, tls, safetyEnabled }` — "aggregate posture report covering every SYS-SEC requirement". |
| 24–29 | `SecurityAccessService`; `config()` pass-through read (:27–29). |
| 31–36 | **`updateConfig(patch)`** — read current, **shallow-merge** `{ ...current, ...patch }`, write, return. **No validation, no authorization** (§8). |
| 38–42 | `checkTwoStep(user)` — SYS-SEC-001: read config, `evaluateTwoStep(cfg.twoStep, user)`. |
| 44–48 | `scanContent(content)` — SYS-SEC-004: `scanDlp(content, cfg.dlpRules)`. |
| 50–54 | `authorizeAccess(ctx)` — SYS-SEC-005: `evaluateContextAccess(cfg.contextAccess, ctx)`. |
| 56–65 | **`posture()`** — SYS-SEC-002/003/006/007 aggregate: `legacyPasswordDisabled(cfg.protocolAccess)`, `evaluateCse(cfg.cse)`, `evaluateTls(cfg.tls)`, and `safetyEnabled = cfg.safety.spoofingBanners && cfg.safety.unauthenticatedActions` (:63 — note `attachmentSafety` does not factor into the boolean). |

### 1.6 `src/ports/outbound/store.ts` (22 lines)

| Lines | Content |
| --- | --- |
| 9–17 | **`SecurityConfig`** aggregate — `twoStep: TwoStepPolicy`, `dlpRules: DlpRule[]`, `protocolAccess: ProtocolAccessPolicy`, `contextAccess: ContextAwareAccessPolicy`, `safety: SafetySettings`, `cse: CsePolicy`, `tls: TlsPolicy`. One document, whole-org scope. |
| 19–22 | `SecurityConfigStore { get(): Promise<SecurityConfig>; set(config): Promise<void> }` — whole-document read/replace, no patch semantics at the port. |

### 1.7 `src/adapters/outbound/in-memory.ts` (31 lines)

| Lines | Content |
| --- | --- |
| 6–19 | **`defaultSecurityConfig()`** — the shipped defaults: `DEFAULT_TWO_STEP_POLICY` (spread copy); two DLP rules — `dlp-cc` credit_card → **block**, `dlp-ssn` ssn → **quarantine** (:9–12); `OAUTH_ONLY_POLICY`; `contextAccess { mode: 'monitor', allowedPostures: ['managed','compliant'] }` (:14); `DEFAULT_SAFETY`; `cse { requirement: 'not_required' }`; `tls { requireTls: true, mtaStsMode: 'enforce' }` (:17). |
| 21–31 | `InMemorySecurityConfigStore` — single private `config` field initialized from the defaults; `get` returns it (same reference — see §8 #4), `set` replaces it. |

### 1.8 `src/index.ts` (19 lines)

Barrel exports (:1–7) + **`createSecurityAccess(overrides = {})`** factory (:12–19): builds an `InMemorySecurityConfigStore` unless overridden, returns `{ service, store }`.

### 1.9 `tests/unit/security-access.test.ts` (116 lines)

Single test file covering all seven SYS-SEC requirements (§7).

---

## 2. Domain model

### 2.1 The `SecurityConfig` aggregate (store.ts:9–17)

One org-wide document with seven policy slots. Field-by-field, with shipped defaults (in-memory.ts:6–19):

| Slot | Type | Default | Evaluated by |
| --- | --- | --- | --- |
| `twoStep` | `TwoStepPolicy` | enforced, admin-phishing-resistant, no SMS | `evaluateTwoStep` |
| `dlpRules` | `DlpRule[]` | cc→block, ssn→quarantine | `scanDlp` |
| `protocolAccess` | `ProtocolAccessPolicy` | oauth/oauth/oauth | `legacyPasswordDisabled` |
| `contextAccess` | `ContextAwareAccessPolicy` | monitor; managed+compliant allowed | `evaluateContextAccess` |
| `safety` | `SafetySettings` | all true | `posture().safetyEnabled` |
| `cse` | `CsePolicy` | not_required | `evaluateCse` |
| `tls` | `TlsPolicy` | requireTls + enforce | `evaluateTls` |

### 2.2 2SV policy invariants (SYS-SEC-001)

- Valid second factors: `totp`, `passkey`, `security_key` (two-step.ts:20–22). `password` is never a second factor; **`sms` is structurally excluded** — even `allowSms: true` would not make `isSecondFactor('sms')` true (the flag only controls the *extra explanatory reason* at :63–65).
- Phishing-resistant set: `passkey`, `security_key` (:13).
- Admin rule applies to both `admin` and `super_admin` (:49).
- Compliance is exactly "zero reasons" (:74) — reasons double as the user-facing remediation list.

### 2.3 DLP action ordering & match shape (SYS-SEC-004)

Severity lattice `allow < warn < quarantine < block` (dlp.ts:12–17); `scanDlp` folds with `moreSevere`, so **one block-matching rule dominates any number of lesser matches**. Every `DlpMatch.sample` is redacted to `•…•` + last 4 (:62–65) — the invariant "never the full secret" is enforced at construction, not at display. Credit-card detection is two-phase (regex candidate → Luhn), so `1234 5678 9012 3456` is *not* a match (fails Luhn) while `4242 4242 4242 4242` is.

### 2.4 Access governance invariants (SYS-SEC-003/005)

- `legacyPasswordDisabled` is a pure predicate over the three protocol slots — one `password` anywhere flips the posture pill red (access-governance.ts:21–23).
- Context-aware access: **`monitor` mode never blocks** — the worst it returns is `monitor_allow` (:51), which callers should log/flag but honour. Only `active` mode can `deny` (:52). `off` bypasses posture entirely (:49). This encodes the standard monitor→active rollout ramp.

### 2.5 Transport invariants (SYS-SEC-002/006/007)

- CSE: `required` without a KMS key is the one unsatisfied state — `'cse-required-but-no-kms-key'` (transport-security.ts:40–42). "Not required" must be a *documented* decision (`'documented-not-required'`). |
- TLS: compliance demands **both** `requireTls` **and** `mtaStsMode === 'enforce'`; `testing` MTA-STS is deliberately non-compliant (:62).
- Safety: three independent switches; the posture boolean composes spoofing banners AND unauthenticated actions (security-service.ts:63).

---

## 3. Application logic

`SecurityAccessService` is intentionally anaemic — every decision is a pure domain function; the service just fetches the config slice and applies it:

- **`checkTwoStep(user)`** (security-service.ts:39–42): per-user compliance verdict + remediation reasons. Callers: none in production yet (posture card shows policy state, not per-user compliance).
- **`scanContent(content)`** (:45–48): the DLP entry point for outbound/composed content. Returns the most-severe action + redacted matches; the caller is responsible for honouring `block`/`quarantine`/`warn` — the service does not itself stop anything.
- **`authorizeAccess(ctx)`** (:51–54): posture decision per §2.4.
- **`posture()`** (:57–65): the read-only aggregate the admin console renders (§6). Pure derivation — calling it never mutates.
- **`updateConfig(patch)`** (:31–36): the only write path. Shallow merge means a patch replaces whole slots (`patch.tls` replaces the entire `tls` object) — it cannot deep-merge nested fields, and it accepts *anything* type-compatible: no invariant checking, no actor identity, no audit trail (§8 #1). `posture()` is the only guardrail, and only after the fact.

---

## 4. Ports & adapters

```
            SecurityAccessService (application)
                       │  get()/set()
                       ▼
             SecurityConfigStore (port, store.ts:19–22)
                       │
                       ▼
        InMemorySecurityConfigStore (adapter, in-memory.ts:21–31)
             seeded by defaultSecurityConfig()
```

- Single outbound port; no clock, no id generator, no inbound adapter — this service is a pure policy library.
- Domain modules import nothing but each other's types; the application layer imports domain + port only; the adapter imports domain defaults to seed. Dependency direction is checked in CI by dependency-cruiser (README).
- Cross-service consumption is in-process composition: the admin console instantiates it via `createSecurityAccess().service` (apps/admin-console/lib/platform.ts:93). No other service imports it — the DLP/2SV hooks that webmail/outbound flows would need are future seams.

---

## 5. Persistence ("DB") schema

**In-memory only — there is no database and nothing is durable on disk today.**

| Store | Structure | Contents | Durability |
| --- | --- | --- | --- |
| `InMemorySecurityConfigStore.config` | one `SecurityConfig` object (in-memory.ts:22) | The whole-org policy aggregate (§2.1) | **None** — process memory; every process restart resets to `defaultSecurityConfig()` |

Aggregate shape as stored (the exact default document):

```jsonc
{
  "twoStep":       { "enforced": true, "adminRequirePhishingResistant": true, "allowSms": false },
  "dlpRules":      [ { "id": "dlp-cc",  "name": "Credit card numbers", "dataClass": "credit_card", "action": "block" },
                     { "id": "dlp-ssn", "name": "US SSN",              "dataClass": "ssn",         "action": "quarantine" } ],
  "protocolAccess":{ "imap": "oauth", "pop": "oauth", "smtp": "oauth" },
  "contextAccess": { "mode": "monitor", "allowedPostures": ["managed", "compliant"] },
  "safety":        { "spoofingBanners": true, "unauthenticatedActions": true, "attachmentSafety": true },
  "cse":           { "requirement": "not_required" },
  "tls":           { "requireTls": true, "mtaStsMode": "enforce" }
}
```

Because the admin console holds its platform on `globalThis` (platform.ts:112–113), the config survives Next dev HMR but not a process restart. Any `updateConfig` call is therefore ephemeral tuning.

---

## 6. UI flow

Admin console (`apps/admin-console/`), nav entry `Security` at `components/admin-nav.tsx:25`.

- **Composition** — `lib/platform.ts:93`: `security: createSecurityAccess().service` (default config; nothing seeds or mutates it — the security surface renders the pristine defaults).
- **Page** — `app/(admin)/security/page.tsx` (server component, `force-dynamic` :21). Fetches **both** `platform.security.config()` and `platform.security.posture()` (:32–33), then renders seven **read-only** control cards (:35–94), one per SYS-SEC id:

| Card | SYS id | `ok` condition (page.tsx line) |
| --- | --- | --- |
| Two-step verification | SYS-SEC-001 | `config.twoStep.enforced && adminRequirePhishingResistant` (:40) |
| Anti-spoofing safety | SYS-SEC-002 | `posture.safetyEnabled` (:48) |
| Protocol access (OAuth-only) | SYS-SEC-003 | `posture.legacyPasswordDisabled` (:56) |
| Data Loss Prevention | SYS-SEC-004 | `config.dlpRules.length > 0` (:66) |
| Context-aware access | SYS-SEC-005 | `config.contextAccess.mode !== 'off'` (:74) |
| Client-side encryption | SYS-SEC-006 | `posture.cse.satisfied` (:82) |
| TLS + MTA-STS | SYS-SEC-007 | `posture.tls.compliant` (:90) |

Each card shows a `StatusPill` (`✓` secondary / `⚠` destructive badge, :23–29), a detail string (e.g. `posture.cse.reason`, `posture.tls.reasons.join(', ')`, `Mode: ${mode}`), and the SYS id in monospace (:126). **There is no edit surface** — the page is a posture dashboard; `updateConfig` has no UI caller (it is exercised only by tests, e.g. flipping IMAP to `password` to prove the pill goes red).

No quarantine/DLP enforcement flows through this UI — DLP verdicts and access decisions have no production call sites yet (§8 #3).

---

## 7. Tests & enforced invariants

`pnpm --filter @email-platform/security-access test:unit` — `tests/unit/security-access.test.ts` (116 lines):

| Invariant | Where |
| --- | --- |
| Password-only user non-compliant with reason `no-valid-second-factor` | :13–17 |
| **SMS does not satisfy 2SV** | :19–25 |
| TOTP member compliant; TOTP-only admin fails with `admin-requires-phishing-resistant-method`; passkey admin passes | :27–39 |
| Luhn-valid card → `block`; sample redacted (ends `4242`, full run absent) | :43–50 |
| Luhn-invalid card ignored; most-severe fold picks `quarantine` from the SSN match (single match total) | :52–60 |
| `monitor` never blocks (`monitor_allow`); `active` denies non-conforming and allows conforming | :64–83 |
| CSE required demands a KMS key; not_required satisfied | :87–91 |
| MTA-STS `testing` non-compliant; `enforce` compliant | :93–96 |
| Default posture healthy: legacy passwords disabled, safety on, TLS compliant | :100–106 |
| `updateConfig` flipping IMAP to `password` flips `legacyPasswordDisabled` to false | :108–115 |

The last case doubles as the (only) demonstration that misconfiguration is *visible* — the posture read is the guardrail, per §3.

---

## 8. Risks / gaps

1. **`updateConfig` has no validation and no authorization** (security-service.ts:31–36). Any caller can shallow-merge arbitrary content into the org security policy — re-enable legacy password access, empty the DLP rule set, downgrade MTA-STS — with no actor identity, no audit event, and no invariant check (e.g. nothing prevents `contextAccess.allowedPostures: []` in `active` mode, which would deny everyone). `posture()` only *reports* the damage afterwards.
2. **Nothing durable** (§5). The whole security posture resets to defaults on every process restart; an admin's policy change would not survive a deploy. There is no file-backed or DB adapter yet.
3. **Evaluators have no enforcement call sites.** `scanContent` is not called from any send path, `authorizeAccess` from any protocol/resource gate, `checkTwoStep` from any login flow. CAP-SEC currently *describes* posture rather than *enforcing* it; the admin console consumes only `config()` + `posture()`.
4. **`get()` returns the live object reference** (in-memory.ts:24–26). A caller mutating the returned config mutates the store without going through `set()` — violating the codebase's immutability rule and bypassing even the shallow-merge path. Cheap fix: return a structured clone.
5. **DLP detector gaps** (acceptable for the profile, worth naming): SSN regex requires dashes (`123456789` passes unseen); IBAN regex has no country length table or mod-97 check (false positives on any `XX99…` token); card regex misses digit runs longer than 19 with separators; `secret_keyword` samples are redacted keywords (low information) while regex classes redact the value — inconsistent evidence quality.
6. **`posture().safetyEnabled` ignores `attachmentSafety`** (security-service.ts:63) — the SYS-SEC-002 pill can show green with attachment safety off; the third switch is silently unrepresented.
7. **`allowSms` is a dead knob.** Setting it true never makes SMS count (`isSecondFactor` hardcodes the exclusion, two-step.ts:20–22); it only suppresses an explanatory reason. Either wire it or remove it.
8. **Single-org aggregate.** One `SecurityConfig` for the whole process — no per-OU or per-domain scoping, at odds with the multi-organisation model elsewhere in the platform (identity-directory's keyed org collection). Multi-tenant deployments would share one policy document.
