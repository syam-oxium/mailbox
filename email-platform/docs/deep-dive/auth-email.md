# auth-email — Deep Dive

> Email authentication for the platform: SPF evaluation, DKIM sign/verify, DMARC alignment + disposition, DMARC aggregate (rua) reporting, MTA-STS/TLS-RPT, and BIMI gating. Implements **CAP-AUTH** (Doc-1 §4.3), acceptance criteria **SYS-AUTH-001…007**. Of the three trust-plane services (auth-email, deliverability, reputation) this is the **only one with a formal ports/adapters layer**, because it is the only one whose job inherently requires I/O (DNS TXT lookups).

Package: `@email-platform/auth-email` (`services/auth-email/package.json:2`). Dependencies: `@email-platform/contracts` (the `AuthVerdict` schema), `@email-platform/domain-core`, `@email-platform/crypto` (RSA-SHA256 primitives), `@email-platform/mail-parsing` (declared; not imported by any current src file).

---

## 1. Source map

```
services/auth-email/
├── src/
│   ├── domain/
│   │   ├── spf.ts             (75 lines)  SPF eval — pure, injectable TxtLookup
│   │   ├── dkim.ts            (77 lines)  DKIM build/parse/verify
│   │   ├── dmarc.ts           (84 lines)  DMARC parse/alignment/disposition
│   │   └── policy-records.ts (117 lines)  rua, MTA-STS, TLS-RPT, BIMI
│   ├── application/
│   │   └── auth-verifier.ts   (89 lines)  AuthVerifier orchestration (async)
│   ├── ports/outbound/
│   │   └── dns.ts              (4 lines)  DnsPort interface
│   ├── adapters/outbound/
│   │   ├── in-memory-dns.ts   (15 lines)  InMemoryDns fake zone
│   │   └── node-dns.ts        (21 lines)  NodeDns — real TXT resolver ✅ FIXED (2026-08-04)
│   └── index.ts               (18 lines)  barrel + createAuthEmail factory
└── tests/unit/
    ├── spf-dmarc.test.ts      (66 lines)
    ├── dkim-verify.test.ts    (79 lines)
    └── policy-records.test.ts (63 lines)
```

### `src/domain/spf.ts` — SPF evaluation (SYS-AUTH-001)

A deliberately pragmatic RFC 7208 subset; the header comment (`spf.ts:1-5`) states the scope: `ip4` (with CIDR), recursive `include`, `all` with qualifiers; DNS supplied as a pure lookup function so the domain layer stays I/O-free.

| Symbol | Lines | Account |
| --- | --- | --- |
| `SpfResult` | `spf.ts:6-7` | Union of the seven RFC 7208 result codes: `pass \| fail \| softfail \| neutral \| none \| temperror \| permerror`. Note `temperror` is in the type but **never produced** by this evaluator (no real DNS → no transient failures). |
| `TxtLookup` | `spf.ts:9` | `(domain: string) => string[] \| undefined` — the synchronous DNS abstraction the whole evaluator runs against. |
| `QUALIFIER` | `spf.ts:11-16` | Map of the four SPF qualifiers to results: `+`→pass, `-`→fail, `~`→softfail, `?`→neutral. |
| `ipv4ToInt` | `spf.ts:18-28` | Parses dotted-quad to a uint32. Rejects anything that isn't exactly 4 integer octets in 0–255 (`spf.ts:20,24`), returns `null` on failure. Builds the int by `(n << 8) \| v` then coerces to unsigned with `n >>> 0` (`spf.ts:27`). **IPv4 only — there is no ip6 path anywhere in the file.** |
| `ipInCidr` | `spf.ts:30-39` | Splits `net/bits`; a missing suffix means `/32` (`spf.ts:32`). Any parse failure or out-of-range prefix returns `false` (`spf.ts:35`). `/0` is special-cased to `true` before the mask computation (`spf.ts:36`) because `0xffffffff << 32` is UB in JS bitwise semantics. Otherwise masks both addresses and compares (`spf.ts:37-38`). |
| `findSpfRecord` | `spf.ts:41-43` | First TXT record starting with `v=spf1` (case-insensitive). |
| `evaluateSpf` | `spf.ts:45-74` | The evaluator proper — full algorithm walk-through in §3. |

### `src/domain/dkim.ts` — DKIM sign + verify (SYS-AUTH-002)

Header comment (`dkim.ts:3-7`): "Relaxed-ish canonicalization over a chosen header set plus a simple body hash. Adequate for the platform's internal auth path; an external-grade signer is an adapter swap." Crypto primitives are imported from `@email-platform/crypto` (`dkim.ts:1`): `bodyHash` (SHA-256 of body, `packages/crypto/src/dkim.ts:47`), `signMessage` / `verifyMessage` (RSA over the canonical string, `packages/crypto/src/dkim.ts:51,58`), and tests use `generateDkimKeyPair` (`packages/crypto/src/dkim.ts:22`).

| Symbol | Lines | Account |
| --- | --- | --- |
| `DkimSignParams` | `dkim.ts:8-15` | Signing input: `privateKeyPem`, `selector`, `domain`, `headers` record, `signedHeaders` order list, `body`. |
| `canonicalizeHeaders` | `dkim.ts:17-26` | Relaxed-style canon: lowercases header names into a Map (`dkim.ts:18-19`), then for each name in `order` emits `name:value` with the value trimmed and internal whitespace collapsed to single spaces (`dkim.ts:23`), joined by `\n` (`dkim.ts:25`). A header missing from the message canonicalizes as an empty value (`?? ''`, `dkim.ts:23`) rather than erroring. |
| `buildDkimSignature` | `dkim.ts:28-43` | Computes `bh=` from the body (`dkim.ts:29`), lowercases and colon-joins `h=` (`dkim.ts:30`), assembles the fixed tag list `v=1; a=rsa-sha256; c=relaxed/relaxed; d=…; s=…; h=…; bh=…` (`dkim.ts:31-39`), forms the canonical string as canonicalized headers + `\ndkim-signature:<tags>; b=` (`dkim.ts:40`), signs it (`dkim.ts:41`), and returns the header value with `b=<sig>` appended (`dkim.ts:42`). |
| `parseDkimSignature` | `dkim.ts:45-55` | Generic `k=v;` tag splitter using `indexOf('=')` so base64 `=` padding inside values survives (`dkim.ts:48-52`). |
| `DkimResult` | `dkim.ts:57` | `'pass' \| 'fail' \| 'none'`. |
| `verifyDkim` | `dkim.ts:59-77` | Verify path — algorithm in §3. Returns `{ result, domain? }` where `domain` is the `d=` tag for DMARC alignment. |

### `src/domain/dmarc.ts` — DMARC parse, alignment, disposition (SYS-AUTH-003)

| Symbol | Lines | Account |
| --- | --- | --- |
| `DmarcPolicy` / `DmarcResult` / `Disposition` | `dmarc.ts:5-7` | `none\|quarantine\|reject`; `pass\|fail\|none`; `deliver\|quarantine\|reject`. |
| `DmarcRecord` | `dmarc.ts:9-18` | Parsed record: `policy`, optional `subPolicy` (sp), `adkim`/`aspf` alignment modes (`'r'` relaxed / `'s'` strict), `pct` percentage. |
| `parseDmarc` | `dmarc.ts:20-36` | Finds the first TXT starting `v=dmarc1` (case-insensitive, `dmarc.ts:21`); splits on `;` then `=`, lowercasing both key and value (`dmarc.ts:23-27`). Unknown/invalid `p=` degrades to `'none'` (`dmarc.ts:28-30`). `adkim`/`aspf` default to relaxed unless exactly `'s'` (`dmarc.ts:32-33`). `pct` is clamped to 0–100, default 100 (`dmarc.ts:34`). Returns `null` when no record exists. |
| `orgDomain` | `dmarc.ts:38-42` | **Naive eTLD+1**: lowercase, split on `.`, keep the last two labels (`dmarc.ts:40-41`). The comment admits it ("naive … Sufficient for relaxed alignment here"); see §8 for the `co.uk` failure mode. |
| `aligned` | `dmarc.ts:44-48` | Strict mode = exact lowercase equality; relaxed mode = `orgDomain(a) === orgDomain(b)`. |
| `DmarcInput` / `DmarcEvaluation` | `dmarc.ts:50-64` | Input carries `fromDomain` (RFC5322.From), the parsed record, SPF result + `spfDomain` (MAIL FROM / envelope domain, `dmarc.ts:54`), DKIM result + `dkimDomain` (d= tag). Output: result, disposition, and the two per-mechanism alignment booleans. |
| `evaluateDmarc` | `dmarc.ts:66-84` | Algorithm in §3. |

### `src/domain/policy-records.ts` — rua / MTA-STS / TLS-RPT / BIMI (SYS-AUTH-004/005/006)

| Symbol | Lines | Account |
| --- | --- | --- |
| `extractRuaMailboxes` | `policy-records.ts:14-21` | Regex `rua=([^;]+)` over the raw DMARC TXT (`:15`), split on `,`, strip a leading `mailto:` per URI (`:17-20`). Empty array when absent. |
| `AggregateRecordRow` / `AggregateReport` | `policy-records.ts:23-35` | Row = `{sourceIp, count, dkim, spf}` with per-mechanism `pass\|fail`; report wraps org name, domain, epoch date range, rows. |
| `AggregateSummary` | `policy-records.ts:37-44` | Totals, pass rate, and `failingSources` ranked for investigation. |
| `summarizeAggregateReport` | `policy-records.ts:47-69` | A row "passes" if `dkim === 'pass' \|\| spf === 'pass'` (`:52`) — a deliberate simplification: raw pass, not alignment-aware. Failing counts accumulate per source IP in a Map (`:54-57`); `passRate` is `1` for an empty report (`:64` — vacuous pass, not 0); failing sources are emitted sorted descending by count (`:65-67`). |
| `MtaStsMode` / `TWO_WEEKS_MS` | `policy-records.ts:75-76` | `none\|testing\|enforce`; 14-day constant. |
| `canEnforceMtaSts` | `policy-records.ts:79-81` | `now - testingSince >= TWO_WEEKS_MS` — enforce only after a ≥2-week testing period (SYS-AUTH-005). |
| `buildMtaStsPolicy` | `policy-records.ts:83-93` | Renders the `.well-known/mta-sts.txt` body: `version: STSv1`, `mode:`, one `mx:` line per host, `max_age:` (default 604800 s = 7 days, `:88`), trailing newline (`:92`). **No guard calls `canEnforceMtaSts` here** — the gate is the caller's responsibility. |
| `buildTlsRptRecord` | `policy-records.ts:96-98` | `v=TLSRPTv1; rua=…`, auto-prefixing `mailto:` where missing. |
| `canPublishBimi` | `policy-records.ts:105-107` | BIMI gate: DMARC policy must be `quarantine` or `reject` **and** `pct === 100` (SYS-AUTH-006). |
| `buildBimiRecord` | `policy-records.ts:109-116` | Throws unless `logoUrl` ends `.svg` (`:110-112` — "SVG Tiny PS"); emits `v=BIMI1; l=…` plus optional `a=<vmcUrl>`. **Does not itself call `canPublishBimi`** — again a caller-side gate. |

### `src/application/auth-verifier.ts` — orchestration (CAP-AUTH)

| Symbol | Lines | Account |
| --- | --- | --- |
| `InboundForAuth` | `auth-verifier.ts:7-15` | The verifier's input: `senderIp`, `mailFromDomain` (envelope), `fromDomain` (header From), header map, body, optional raw `DKIM-Signature` header value. |
| `AuthResult` | `auth-verifier.ts:17-20` | `{ verdict: AuthVerdict, disposition }` — `AuthVerdict` is the shared contract schema (`packages/contracts/src/events.ts:19-25`: spf/dkim/dmarc enums + `aligned` boolean), so downstream services consume the verdict without importing this service. |
| `AuthVerifier.verify` | `auth-verifier.ts:26-88` | The one public method; full algorithm in §3. Constructor takes only a `DnsPort` (`auth-verifier.ts:24`). |

### `src/ports/outbound/dns.ts` — the DNS port

`DnsPort` (`dns.ts:2-4`): a single method `txt(name): Promise<string[] | undefined>`. The comment (`dns.ts:1`) notes it is "stubbed in dev; a real resolver is an adapter swap — Doc-1 §11.1".

### `src/adapters/outbound/in-memory-dns.ts` — the fake-zone adapter

`InMemoryDns` (`in-memory-dns.ts:4-15`): a `Map<string, string[]>` zone; `set(name, txts)` lowercases the name and returns `this` for chaining (`:7-10`); `txt(name)` lowercases and looks up (`:12-14`). Used by tests and the default factory.

### `src/adapters/outbound/node-dns.ts` — the real resolver ✅ FIXED (2026-08-04)

`NodeDns` (`node-dns.ts:11-21`): the production `DnsPort` adapter ("the adapter swap Doc-1 §11.1 anticipated") over `node:dns/promises` `resolveTxt`. TXT records arrive chunked (255-byte strings); each record's chunks are joined so SPF/DKIM/DMARC values parse whole. **Every failure — NXDOMAIN, no data, timeout, servfail — resolves to `undefined` ("no record")**, which the evaluators treat as `none`: inbound auth fails OPEN to unauthenticated (banner) rather than inventing a pass or a fail from an infrastructure error. Composed by the inbound-security daemon (see §6).

### `src/index.ts` — barrel + factory

Re-exports all four domain modules, the verifier, `DnsPort`, `InMemoryDns`, and (✅ FIXED 2026-08-04) `NodeDns`. `createAuthEmail(dns = new InMemoryDns())` returns `{ verifier: new AuthVerifier(dns), dns }` — the returned `dns` handle is how tests seed the zone.

---

## 2. Domain model

### SPF

| Type | Field | Meaning | Invariant |
| --- | --- | --- | --- |
| `SpfResult` | — | one of 7 RFC 7208 codes | `temperror` declared but never produced (`spf.ts:6-7`) |
| `TxtLookup` | — | sync `domain → txts?` | must be pure/pre-populated; the evaluator never awaits |

### DKIM

| Type | Field | Meaning | Invariant |
| --- | --- | --- | --- |
| `DkimSignParams` | `privateKeyPem` | PKCS8 PEM | required |
| | `selector` / `domain` | `s=` / `d=` tags | become part of the DNS key name `<selector>._domainkey.<domain>` |
| | `headers` | full header map | lookup is case-insensitive (`dkim.ts:18-19`) |
| | `signedHeaders` | ordered list for `h=` | order is part of the signature; missing headers sign as empty |
| | `body` | raw body string | hashed exactly as given — no body canonicalization beyond what the caller did |
| Signature tags | `v,a,c,d,s,h,bh,b` | fixed `v=1 a=rsa-sha256 c=relaxed/relaxed` (`dkim.ts:31-34`) | `x=`/`t=` (expiry/timestamp) and `l=` (body length) are never emitted or checked |

### DMARC

| Type | Field | Meaning | Invariant |
| --- | --- | --- | --- |
| `DmarcRecord` | `policy` | `p=` | invalid values degrade to `none` (`dmarc.ts:28-30`) |
| | `subPolicy` | `sp=` | **parsed, never applied** (`dmarc.ts:11-12,31`; nothing reads it in `evaluateDmarc`) |
| | `adkim`/`aspf` | alignment mode | default relaxed (`dmarc.ts:32-33`) |
| | `pct` | sampling percentage | clamped 0–100, default 100 (`dmarc.ts:34`); **parsed, never applied** to disposition |
| `DmarcEvaluation` | `result` | pass/fail/none | `none` iff no record (`dmarc.ts:67-69`) |
| | `disposition` | deliver/quarantine/reject | on fail, maps 1:1 from `policy` (`dmarc.ts:80-82`) — `pct`/`sp` ignored |
| | `dkimAligned`/`spfAligned` | per-mechanism alignment | pass ⇔ at least one is true (`dmarc.ts:77`) |

### Policy records

| Type | Field | Meaning | Invariant |
| --- | --- | --- | --- |
| `AggregateSummary` | `passRate` | passing/total | `1` on an empty report (`policy-records.ts:64`) |
| | `failingSources` | ranked failing IPs | sorted descending by count (`policy-records.ts:67`) |
| MTA-STS | mode | none/testing/enforce | enforce gated by 14 days of testing (`policy-records.ts:76-81`) |
| BIMI | logo | SVG URL | must end `.svg` or `buildBimiRecord` throws (`policy-records.ts:110-112`); publishable only at quarantine/reject + pct=100 (`:105-107`) |

### Verifier

| Type | Field | Meaning |
| --- | --- | --- |
| `InboundForAuth` | `mailFromDomain` vs `fromDomain` | envelope (SPF identity) vs header From (DMARC identity) — keeping these distinct is what makes alignment meaningful (`auth-verifier.ts:9-10`, `dmarc.ts:54`) |
| `AuthVerdict` (contract) | `spf,dkim,dmarc,aligned` | Zod-validated shape in `packages/contracts/src/events.ts:19-25`; also embeds in `InboundMessageReceivedSchema` (`events.ts:27-33`) |

---

## 3. Application logic

### `evaluateSpf(domain, senderIp, lookup, depth = 0)` — `spf.ts:45-74`

1. **Recursion cap**: `depth > 10` → `permerror` (`spf.ts:51`). This is the RFC 7208 §4.6.4 lookup-limit analogue, applied as include depth rather than total mechanism-lookup count.
2. **Record fetch**: `findSpfRecord(lookup(domain))`. No record → `none` at the top level, but `permerror` inside an include (`spf.ts:53`), matching RFC 7208 §5.2 (an `include` target without an SPF record is a permanent error).
3. **Term walk** (`spf.ts:55-72`): split the record on whitespace, drop the `v=spf1` token, iterate in order:
   - Qualifier extraction (`spf.ts:57-59`): if the first character is one of `+-~?` it is the qualifier, else implicit `+`. `result` is the qualifier's mapped `SpfResult`.
   - `all` (`spf.ts:61`): terminal — returns the qualifier result immediately (`-all`→fail, `~all`→softfail, …).
   - `ip4:<cidr>` (`spf.ts:62-65`): CIDR match via `ipInCidr`; on match return the qualifier result, else continue.
   - `include:<domain>` (`spf.ts:66-70`): recurse with `depth + 1`. **Only a `pass` from the included policy matches** (`spf.ts:68`) — fail/softfail/neutral/permerror from an include is silently treated as no-match and the walk continues. (RFC 7208 says an include returning permerror should propagate permerror; this subset does not — see §8.)
   - `a`, `mx`, `exists`, `ptr` (`spf.ts:71`): **skipped entirely** — the comment states "without resolver data we cannot assert a match". They neither match nor error.
4. **Fallthrough** (`spf.ts:73`): a record with no matching mechanism and no `all` → `neutral` (RFC 7208 §4.7 default).

### `buildDkimSignature(params)` / `verifyDkim(...)` — `dkim.ts:28-43`, `dkim.ts:59-77`

**Sign** (see §1 table for the per-line account): body hash → tag string → canonical = canonicalized headers + `\ndkim-signature:<tags>; b=` → RSA-SHA256 sign → append `b=`.

**Verify**:
1. No signature header → `{ result: 'none' }` (`dkim.ts:65`).
2. Parse tags; missing DNS public key, `b`, `h`, or `d` → `fail` (with `domain` still reported when present) (`dkim.ts:66-68`).
3. **Body-hash gate**: if a `bh=` tag exists and differs from `bodyHash(body)` → `fail` — this is the tamper check the tests exercise (`dkim.ts:70`; test `dkim-verify.test.ts:31-43`).
4. Reconstruct the canonical string: strip the signature value out of `b=` with `replace(/b=[^;]*/, 'b=')` (`dkim.ts:73`) — a regex, so it assumes `b=` appears once and is `;`-delimited — canonicalize headers in `h=` order, append `\ndkim-signature:<tags-with-empty-b>` (`dkim.ts:74`).
5. `verifyMessage(dnsPublicKey, canonical, tags.b)` decides pass/fail (`dkim.ts:75-76`).

Note the sign/verify canonical strings are constructed slightly differently (signer appends `"; b="`, verifier relies on the regex-blanked `b=` inside the tag string) but produce the same bytes for signatures this module built — the round-trip test (`dkim-verify.test.ts:16-29`) enforces that.

### `evaluateDmarc(input)` — `dmarc.ts:66-84`

1. No record → `{ result: 'none', disposition: 'deliver' }` (`dmarc.ts:67-69`).
2. **DKIM alignment** (`dmarc.ts:70-73`): DKIM must be `pass` *and* a `dkimDomain` present *and* `aligned(dkimDomain, fromDomain, adkim)`.
3. **SPF alignment** (`dmarc.ts:74-75`): SPF `pass` *and* `aligned(spfDomain, fromDomain, aspf)` — `spfDomain` is the MAIL FROM domain.
4. **Pass** ⇔ either aligned (`dmarc.ts:77-78`) → `deliver`.
5. **Fail** → disposition = `policy` mapped directly: reject→reject, quarantine→quarantine, none→deliver (`dmarc.ts:80-83`). **`pct` is not consulted** (RFC 7489 §6.6.4 sampling is unimplemented) and **`sp` is not consulted** (subdomain From-domains get the org policy `p=`, not `sp=`).

### `summarizeAggregateReport(report)` — `policy-records.ts:47-69`

Single pass over rows: `dkim==='pass' || spf==='pass'` counts as passing; failing rows accumulate `count` per `sourceIp` in a Map; result carries `total`, `passing`, `failing`, `passRate` (1.0 when total=0), and `failingSources` sorted by descending count — the "rank failing sources for review" behaviour SYS-AUTH-004 asks for (verified by `policy-records.test.ts:19-34`).

### MTA-STS / TLS-RPT / BIMI gates

- `canEnforceMtaSts(testingSince, now)`: pure timestamp arithmetic against `TWO_WEEKS_MS` (`policy-records.ts:79-81`).
- `buildMtaStsPolicy`: pure string rendering; caller must gate mode transitions.
- `canPublishBimi(policy, pct)`: `(quarantine|reject) && pct === 100` (`policy-records.ts:105-107`).
- `buildBimiRecord`: throws `Error` (not `ValidationError`) on non-SVG logo (`policy-records.ts:110-112`).

### `AuthVerifier.verify(msg)` — `auth-verifier.ts:26-88`

The interesting part of this class is the **async-DNS → sync-TxtLookup bridge**. `evaluateSpf` is pure and synchronous, but real DNS is async. Rather than making the domain async, the verifier *prefetches* the whole SPF include-chain into a cache, then hands the domain a synchronous lookup over that cache:

1. **SPF prefetch** (`auth-verifier.ts:28-39`): `prefetch(domain, depth)` — bail at `depth > 10` or if cached (mirroring the evaluator's own recursion cap so the prefetch can't loop); `await dns.txt(domain)` into `txtCache`; find the `v=spf1` record; for every `include:` term recurse. Then `lookup = (d) => txtCache.get(d)` (`auth-verifier.ts:40`) and `evaluateSpf(msg.mailFromDomain, msg.senderIp, lookup)` (`auth-verifier.ts:41`). Because only `include:` targets are prefetched and only `include:`/`ip4:`/`all` are evaluated, the cache is exactly sufficient.
2. **DKIM** (`auth-verifier.ts:44-66`): re-parses the `DKIM-Signature` value inline (duplicating `parseDkimSignature` logic with `Object.fromEntries`, `auth-verifier.ts:44-51`); if `s=` and `d=` are present, fetches `"<s>._domainkey.<d>"` TXT (`auth-verifier.ts:56`), finds the record containing `p=`, and extracts the key material by splitting on `;` then `p=` (`auth-verifier.ts:57-64`). Passes everything to `verifyDkim`.
3. **DMARC** (`auth-verifier.ts:69-77`): `parseDmarc(await dns.txt("_dmarc." + fromDomain))` — note: **only the exact From-domain is queried**; the RFC 7489 fallback to the organizational domain's `_dmarc` record when the subdomain has none is not implemented. Then `evaluateDmarc` with the envelope domain as `spfDomain` and the DKIM `d=` as `dkimDomain`.
4. **Result** (`auth-verifier.ts:79-87`): contract-shaped `AuthVerdict` (`aligned = dkimAligned || spfAligned`) plus the DMARC `disposition`.

---

## 4. Ports & adapters

auth-email is the **only** service of the three with a formal hexagon:

- **Outbound port**: `DnsPort` — `src/ports/outbound/dns.ts:2-4`, one method `txt(name): Promise<string[] | undefined>`. It is the service's single I/O seam.
- **Adapters**: `InMemoryDns` — `src/adapters/outbound/in-memory-dns.ts:4-15`, a lowercased-name `Map` zone with chainable `set` (tests + default factory). ✅ FIXED (2026-08-04): the anticipated production adapter now exists — `NodeDns` (`src/adapters/outbound/node-dns.ts`), a real TXT resolver over `node:dns/promises` that maps every resolver failure to `undefined` ("no record" → `none`; fail-open, never a fabricated verdict). The inbound daemon composes it (§6).
- **Domain purity**: everything in `src/domain/` is synchronous and I/O-free; `spf.ts` takes DNS as a function argument, `dkim.ts` takes the public key as a string argument, `dmarc.ts`/`policy-records.ts` are pure parsers/calculators. The application layer (`AuthVerifier`) is the only class that touches the port.
- **Factory**: `createAuthEmail(dns = new InMemoryDns())` (`src/index.ts:12-17`) wires the default.

Contrast (per the platform convention): deliverability declares its `Clock`/`BlocklistMonitor` seams inline in its application file, and reputation has no ports at all — see the sibling deep-dives.

---

## 5. Persistence ("DB") schema

**There is no database and no file store. The service is stateless-per-call plus one in-memory fake.**

- The domain layer holds no state at all (pure functions).
- `AuthVerifier` holds no state between `verify` calls; the `txtCache` Map (`auth-verifier.ts:28`) is scoped to a single `verify` invocation.
- The only durable-looking state is `InMemoryDns.zone` (`in-memory-dns.ts:5`) — a dev/test fixture, not persistence.

**What a durable/production deployment would need:**
1. A real `DnsPort` adapter. ✅ FIXED (2026-08-04): `NodeDns` exists (`src/adapters/outbound/node-dns.ts`) — though it deliberately maps resolver failures to `undefined`/"no record" (→ `none`, fail-open) rather than to `temperror`, which the codebase still never emits; the timeout budget lives in the consuming daemon's `createVerifierAuthenticate` (5 s), not here.
2. A DKIM **key store** — `buildDkimSignature` takes `privateKeyPem` as an argument; today keys live in identity-directory's domain registrations (webmail's outbound signer resolves them from `reg.dkim.privateKey`, `apps/webmail/lib/platform.ts:285-291`) — auth-email itself stores none.
3. A **rua ingestion store** if aggregate reports should accumulate: `summarizeAggregateReport` is a pure function over a report you already have; nothing fetches, parses XML, or persists summaries.
4. An **MTA-STS state record** (`mode`, `testingSince`, policy `id`) so `canEnforceMtaSts` has a real `testingSince` to check — currently the caller must supply it.

---

## 6. UI flow

**The original striking finding — "`AuthVerifier` is wired into nothing" — is no longer true.** ✅ FIXED (2026-08-04): the inbound-security **MX daemon** now composes it: `services/inbound-security/src/daemon.ts` wires `authenticate: createVerifierAuthenticate(new AuthVerifier(new NodeDns()))` (public-barrel import of `@email-platform/auth-email` — the huddle-sfu composition precedent), so every message arriving on :25 gets a real SPF/DKIM/DMARC verdict over live DNS. The bridge (`services/inbound-security/src/adapters/inbound/verifier-auth.ts`) maps the contract `AuthVerdict` onto the pipeline's `AuthResults` (`neutral`/`temperror`/`permerror` → `none`; ARC always `none`), enforces a 5 s wall-clock budget, and degrades to all-`none` on any failure — never a fabricated pass/fail.

- **Inbound path**: the pipeline still consumes a caller-supplied verdict (`const { dmarc, spf, dkim } = msg.auth` — quarantine on `dmarc === 'fail'`, spam on `spf-fail-no-dkim`, `services/inbound-security/src/domain/pipeline.ts:76-81`, dkim-fail scoring at `:95`) — but in the deployed daemon that verdict is now **produced by `AuthVerifier.verify`**, not hardcoded. Still supplying literal verdicts by hand: the admin-console demo seed (`apps/admin-console/lib/platform.ts` — spoof/malware fixtures) and the e2e flow (`tests/e2e/src/flows.test.ts:103`); those are test/demo surfaces, not production paths.
- **Outbound DKIM signing** does **not** use this service either: webmail's SMTP relay signs via its own `DkimSignConfig` in the mailbox service (`services/mailbox/src/adapters/outbound/smtp-relay.ts:6,53-59,94-97`), resolved per-From-domain from identity-directory registrations (`apps/webmail/lib/platform.ts:285-291`, wired at `:477`).
- **Admin console**: the Domains page speaks about SPF/DKIM/DMARC ("we verify deliverability (MX, SPF, DKIM, DMARC)", `apps/admin-console/app/(admin)/domains/page.tsx:96`) but that verification is identity-directory's `NodeDnsVerifier` record grading (`apps/admin-console/lib/platform.ts:74`), not this service. The dashboard shows a "DMARC reject enforced" stat from admin-control-plane policy (`apps/admin-console/app/(admin)/dashboard/page.tsx:36-39`), and the Policy page toggles `dmarcRejectEnforced` (`apps/admin-console/app/(admin)/policy/page.tsx:28`) — again a policy flag, not an evaluation by auth-email.
- **Webmail**: zero references.

So auth-email is now **plugged in on the inbound path** (the one its verdict shape was built for). Surfaces that remain un-wired to this service, deliberately or not: outbound DKIM signing (mailbox's own `SmtpRelayOutbound` signer), the admin console's domain record grading (identity-directory's `NodeDnsVerifier`), webmail (zero references), and the e2e suite's declared-but-unused dependency (`tests/e2e/package.json:21` — it still hard-codes verdicts). Policy-records helpers (rua/MTA-STS/TLS-RPT/BIMI) also still have no production caller.

---

## 7. Tests & enforced invariants

`tests/unit/` — 3 files, 13 `it` blocks, all vitest.

### `spf-dmarc.test.ts`

| Test | Lines | Invariant enforced |
| --- | --- | --- |
| ip4 CIDR pass | `:12-14` | `198.51.100.42` inside `ip4:198.51.100.0/24` → `pass` |
| include chain pass | `:16-18` | pass propagates from `_spf.relay.com` include (`zone` at `:6-9`) |
| `-all` fail | `:20-22` | unlisted IP hits `-all` → `fail` |
| no record → none | `:24-26` | top-level missing SPF → `none` |
| DMARC parse | `:30-34` | `p=reject`, `adkim=s` parsed |
| relaxed org alignment | `:36-38` | `orgDomain('mail.acme.com') === 'acme.com'` |
| SPF-only aligned pass | `:40-52` | DKIM `none` + relaxed-aligned SPF pass ⇒ DMARC pass/deliver |
| p=reject fail | `:54-65` | unaligned fail under `p=reject` ⇒ result fail, disposition reject |

### `dkim-verify.test.ts`

| Test | Lines | Invariant enforced |
| --- | --- | --- |
| sign→verify round-trip | `:16-29` | 2048-bit keypair; verify returns pass + `domain='acme.com'` |
| body tamper | `:31-43` | altered body ⇒ `fail` (the `bh` gate at `dkim.ts:70`) |
| full-verifier integration | `:47-78` | `createAuthEmail()` + seeded `InMemoryDns` zone (SPF, `sel1._domainkey`, `_dmarc` at `:50-53`): SPF pass, DKIM pass, DMARC pass, aligned, deliver — the whole §3 pipeline end-to-end |

### `policy-records.test.ts`

| Test | Lines | Invariant enforced |
| --- | --- | --- |
| rua extraction | `:13-17` | two `mailto:` URIs parsed |
| aggregate summary | `:19-34` | total=100, passing=90, passRate≈0.9, failing source `203.0.113.9` aggregated to count 10 and ranked first |
| MTA-STS window | `:39-42` | 5 days → blocked, 15 days → allowed |
| policy + TLS-RPT rendering | `:43-48` | `mode: enforce`, `mx:` lines, `v=TLSRPTv1; rua=mailto:…` |
| BIMI gate | `:52-56` | none/100 ✗, quarantine/50 ✗, reject/100 ✓ |
| BIMI record | `:57-62` | rendered record; `.png` throws `/SVG/` |

**Not tested**: recursion-cap permerror, include-of-missing-record permerror, `/0` CIDR, qualifier `~`/`?` paths, `pct`/`sp` behaviour (unsurprising — they do nothing), `parseDkimSignature` as a unit, `AuthVerifier`'s DKIM key extraction against malformed DNS records, strict-alignment failures.

---

## 8. Risks / gaps

1. **`pct` and `sp` parsed but not applied** (`dmarc.ts:31,34` vs `evaluateDmarc` at `dmarc.ts:66-84`). A domain publishing `p=reject; pct=5` (staged rollout) gets 100% reject here; a subdomain From under `sp=none` still gets the org's `p=`. Also no org-domain `_dmarc` fallback lookup (`auth-verifier.ts:69` queries only the exact From-domain), so subdomain mail from a domain that publishes DMARC only at the org apex evaluates as `none`/deliver.
2. **Naive `orgDomain`** (`dmarc.ts:38-42`): last-two-labels breaks on multi-label public suffixes — `orgDomain('acme.co.uk') === 'co.uk'`, so *any* `.co.uk` sender relaxed-aligns with any other `.co.uk` domain. That converts relaxed alignment into a spoofing hole for ccTLD-registered domains. A public-suffix list is the fix.
3. **IPv4-only SPF subset** (`spf.ts:18-39,62-71`): no `ip6:`, and `a`/`mx`/`exists`/`ptr` are skipped silently. Mail from IPv6 senders or from domains whose SPF relies on `a`/`mx` will evaluate `neutral` even when it should pass — and, worse, a legitimate sender authorized via `mx` followed by `-all` evaluates **fail**. Include results other than pass are swallowed rather than propagating permerror (`spf.ts:66-70`).
4. **`temperror` unreachable**: the result type declares it but no code path emits it; a production DNS adapter timing out would surface as an exception from `dns.txt`, not a graceful `temperror` verdict — `AuthVerifier.verify` has no try/catch.
5. **AuthVerifier unwired** (§6). ✅ FIXED (2026-08-04): the MTA edge now calls it — the inbound daemon injects `createVerifierAuthenticate(new AuthVerifier(new NodeDns()))`, so DMARC enforcement runs for real on port-25 mail (with the fail-open degradation posture described in §6). Note the enforcement quality is bounded by risks #1–#3 above: with the IPv4-subset SPF and simplified DKIM, DMARC quarantine in practice gates on SPF alignment. The `tests/e2e/package.json:21` dependency remains dead weight.
6. **DKIM subset**: fixed header canon (no `simple`), no body canonicalization step distinct from the caller's input, no `l=`/`t=`/`x=` tags, verifier's `b=`-stripping regex (`dkim.ts:73`) assumes well-formed single-`b=` values, and `AuthVerifier` re-implements tag parsing inline (`auth-verifier.ts:44-51`) instead of reusing `parseDkimSignature` — a drift risk between the two parsers.
7. **Gates are advisory**: `buildMtaStsPolicy` and `buildBimiRecord` do not internally enforce `canEnforceMtaSts` / `canPublishBimi`; a careless caller can render an enforce policy on day 1 or a BIMI record at `p=none`.
8. **rua summarization is not alignment-aware** (`policy-records.ts:52`): a row passing raw SPF from a non-aligned domain counts as "passing", overstating DMARC health relative to what receivers actually enforced; and `passRate = 1` for an empty report (`:64`) can read as "healthy" when it means "no data".
