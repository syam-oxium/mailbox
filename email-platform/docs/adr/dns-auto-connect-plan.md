# "Connect your domain automatically" — the definitive plan

## 1. What you already have

The hard per-domain machinery is done. `IdentityService.startDomainVerification` already mints a unique verification token + a unique 2048-bit DKIM keypair for any typed domain (idempotently), `requiredDnsRecords()` composes the 5-record set (ownership TXT, MX, SPF, DKIM, DMARC) from per-install env config (`readMailDnsConfig`), and `checkDnsRecords` live-grades every record against real DNS (`verified` / `not_propagated` / `mismatch`) via `NodeDnsVerifier`. That grading engine is not just useful — it is literally the verification step the Domain Connect spec *mandates* after any automatic apply (the redirect back from a registrar is not proof of application). So everything you're about to build sits **in front of** existing code; nothing gets thrown away.

## 2. How Zoho / Google Workspace / Microsoft 365 actually do it

All three use **Domain Connect**, an open protocol GoDaddy originated: the service provider publishes a JSON *template* of records (with `%variable%` placeholders for the per-domain token/DKIM), discovers the user's DNS host via a TXT record at `_domainconnect.<domain>`, and redirects the user to the DNS provider's own consent page (a signed "apply" URL). The user logs in *at their registrar*, approves, records are written, and the service provider polls DNS to confirm. Zoho's supported list — GoDaddy, IONOS, Cloudflare — is exactly the set of major registrars with live Domain Connect implementations (~20 providers, roughly a third of .com; Namecheap, Route 53, Hostinger, Porkbun, OVH, Wix have **no** support). For everyone else, Zoho/Google/M365 fall back to detected-provider manual instructions with copy buttons and auto-re-verification — i.e., a nicer version of what you already have. The only way to cover the non-Domain-Connect majority automatically is **Entri**, a $249+/mo cloud SaaS that mixes Domain Connect with proprietary registrar automation — a poor fit for a self-hostable product. Crucially, none of the big three ever asks users to paste registrar credentials or API keys; consent always happens at the provider.

Two live facts that shape everything below (probed 2026-07-03):
- `_domainconnect.oxium.org` and `_domainconnect.threadmail.space` both resolve to `domainconnect.api.godaddy.com` — the one-click flow works for your entire current customer base **the day GoDaddy deploys your template**.
- A template merged into the GitHub registry on 2026-07-01 still returns 404 at GoDaddy/IONOS today — repo merge ≠ deployment. Each provider deploys after its own email-based review ("days to weeks", no SLA). **The button is gated on GoDaddy answering an email, not on code.** That's why the paperwork is a day-1 action.

---

## 3. Phased plan

### Phase 0 — Start the external clock (day 1, ~half a day, no product code)

This is the only step with a lead time you don't control, so it goes first.

**What ships:** a Domain Connect template PR + signing key + onboarding emails.

1. Author `threadmail.space.mail.json` for the [Domain-Connect/Templates](https://github.com/Domain-Connect/Templates) registry. Keep everything fixable fixed — easiest possible review:
   - MX → `mail.threadmail.space` (fixed), record type `SPFM` with `ip4:187.127.189.84` (fixed; the registry forbids raw `v=spf1` TXT in templates), TXT verification `"<prefix>=%verifytoken%"`, DKIM TXT at `%dkimselector%._domainkey` (or fixed selector) with data `"v=DKIM1; k=rsa; p=%dkimp%"`, DMARC TXT at `_dmarc` with `txtConflictMatchingMode: "All"` and `essential: "OnApply"`.
   - `syncPubKeyDomain: "threadmail.space"` (mandatory for new templates; unsigned `warnPhishing` templates are dead at GoDaddy and Cloudflare — verified live), `syncRedirectDomain: "threadmail.space"`, `groupId`s per record so sections can apply independently later.
2. Test in the online editor (apex + subdomain — PRs without editor results are not reviewed), run `dc-template-linter`, open the PR. Measured merge time: 0–3 days.
3. Mint one RS256 keypair; publish the public key as TXT at `_dck1.threadmail.space` (`p=1,a=RS256,d=<base64>`, split across multiple TXT strings if long). Private key: a file next to the DKIM keys on the data volume, mode 0600, path via env (`DOMAIN_CONNECT_SIGNING_KEY_PATH`). No KMS, no signing service — one install, one key.
4. Email `domainconnect@godaddy.com` (covers oxium.org and your whole current base), and in the same sitting `domain-connect@cloudflare.com` (auto-ingests repo updates after initial onboarding) and `domain_connect_admin@domain.ionos.com`. Three emails, marginal cost near zero.

**Lead time:** PR merge 0–3 days; **GoDaddy deployment realistically 2–8 weeks, unbounded upside** — unpublished criteria, discovered only by the email. **Risk:** rejection or contractual demands; mitigated by the fact that Phases 1 is valuable regardless.

### Phase 1 — Ship-now magic, zero external approvals (~3–4 days)

**User-visible UX:** type `oxium.org` → card shows a **"GoDaddy" provider badge** → a **"Open your DNS settings at GoDaddy"** button deep-links straight into their DNS editor → **"Copy all records"** one-click → user pastes, returns to the still-open tab → status chips **flip to green on their own** (auto-poll), domain flips to Verified. This is Zoho's fallback UX — honestly ~80% of the perceived magic — and it works for **100% of domains**, not the Domain Connect third.

**New modules (respecting the hexagon — domain pure, I/O behind ports, no cross-service imports):**

| File | What |
|---|---|
| `services/identity-directory/src/domain/dns-provider.ts` | Pure NS-suffix → provider mapping. ~10 entries, not 56: `domaincontrol.com`→GoDaddy, `ns.cloudflare.com`→Cloudflare, `registrar-servers.com`→Namecheap, `awsdns-*`→Route53, `dns-parking.com`/`hostinger.com`→Hostinger, `ui-dns.*`→IONOS, `squarespacedns.com`, `wixdns.net`, `ns.porkbun.com`, `googledomains.com` (ambiguous — label "Google Cloud DNS / former Google Domains"). Returns `{ id, displayName, deepLinkTemplate, supportsDomainConnect }`; unknown suffix → generic fallback (current behavior). Majority-vote across NS hosts; parking-suffix set → "domain is parked" message. |
| `services/identity-directory/src/ports/outbound/domain-connect.ts` | `DomainConnectSettingsPort { fetchSettings(domain): Promise<DomainConnectSettings \| null> }` (providerId, providerDisplayName, urlSyncUX, urlAPI, urlControlPanel), plus `checkTemplateSupport(urlAPI, providerId, serviceId): Promise<boolean>` — used in Phase 2 but defined now. |
| `services/identity-directory/src/ports/outbound/repositories.ts` | Add `nsRecords(name): Promise<string[]>` to `DnsVerifierPort`. |
| `services/identity-directory/src/adapters/outbound/node-dns.ts` | `NodeDnsVerifier.nsRecords` via `dns.resolveNs`, same catch→`[]` convention. |
| `services/identity-directory/src/adapters/outbound/domain-connect-http.ts` | Fetch adapter for the port. **SSRF-guarded**: the `_domainconnect` TXT value is attacker-influenceable — validate hostname syntax, force https:443, resolve and reject private/link-local IPs, require `application/json`, cap size, 4s timeout, browser-like UA (GoDaddy 403s curl UAs from some IPs — treat 403 as "unknown", never "unsupported"). This is the service's first HTTP client; it lives behind the port so the application layer stays clean. |
| `services/identity-directory/src/adapters/outbound/in-memory.ts` | `StubDnsVerifier.publishNs(...)` + a stub settings adapter for tests. |
| `services/identity-directory/src/application/identity-service.ts` (or sibling `domain-connect-service.ts`) | `detectDnsProvider(actor, domain)` composing NS mapping + Domain Connect discovery (`Promise.allSettled`, degrade gracefully — NS-only is enough to render; DC settings upgrade to authoritative and supply `urlControlPanel` as the preferred deep link). Gate on `admin.mail_policy.manage` like everything else. Wire new deps in `src/index.ts`. |
| `apps/admin-console/app/(admin)/domains/provider-badge.tsx` | Badge (reuse `@email-platform/ui` Badge) + deep-link button; fed by `detectDnsProvider` in the `DomainView` assembly in `page.tsx`. |
| `apps/admin-console/app/(admin)/domains/auto-recheck.tsx` | ~30-line `'use client'` poller: `setInterval` → `router.refresh()` (the page is already `force-dynamic` and re-grades on every render) until `allVerified`, then stop. Poll every ~30s, cap at ~30 min, show "checking…" state. **No daemon, no queue** — none exists in the codebase and none is needed. |
| Copy-all button | Small addition next to `dns-records-table.tsx` reusing `copy-button.tsx` (tab-separated or zone-file snippet). |
| Tests | `tests/unit/dns-provider.test.ts`, `tests/unit/domain-connect-discovery.test.ts` (stub-injected), `apps/admin-console/test/domains-provider.test.tsx` (RTL + the mandatory axe pass). |
| `docs/traceability/matrix.yaml` | Append new test files as evidence under `SYS-FND-001` (and relevant `UI-ADM-*`), or `pnpm verify` goes red. 30 minutes; don't forget. |

**Dependencies:** none external. **Risks:** low — everything is additive read-path (DNS lookups, one outbound GET, a badge, a timer); nothing touches Postfix, mail flow, or stored data. Deep-link URL patterns for a few providers drift over time — prefer the runtime `urlControlPanel` from DC discovery whenever available, static table as fallback.

### Phase 2 — The one-button Domain Connect sync flow (~2–3 days of code; calendar-gated on Phase 0)

**User-visible UX:** for GoDaddy (later Cloudflare/IONOS) domains, a primary **"Set up automatically at GoDaddy"** button. Click → redirected to `dcc.godaddy.com`, log in, see the exact 5 records on GoDaddy's consent screen, approve → records written → land back on `/domains` → the Phase-1 poller flips everything green. Manual flow stays as the always-visible escape hatch.

**Design decisions (from the adversarial review — these matter):**
- **Gate the button on the live template-support probe**, not config: `GET {urlAPI}/v2/domainTemplates/providers/threadmail.space/services/mail` → 200. This means you ship Phase 2's code *while waiting* for GoDaddy, and the button auto-appears the day they deploy — no release needed, no broken button before.
- **The callback is garnish, not load-bearing.** The spec says the redirect back proves nothing; Plesk ships callback-less; your `SessionStore` is per-process in-memory (a container restart mid-flow strands the return at `/login`). So: `redirect_uri` → a plain page under `(admin)` (auto session-gated by the layout) that just re-runs `checkDnsRecords`; the Phase-1 poller is the real return mechanism. Treat all returned query params as untrusted display state; `state` = CSRF token in a short-lived httpOnly cookie.
- **Write the ~200-line sync-URL builder + RS256 signer yourself.** Both community npm packages (`domain-connect-ts`, `domainconnect`) are <1 year old with low adoption, and depcruise's domain-purity rule forbids them in the domain layer anyway. Canonicalization (URL-encode names+values, sort lexicographically by encoded name, join with `&`) is pure domain code; the RSA-SHA256 signing goes behind a tiny `UrlSignerPort` with a `node:crypto` adapter reading the Phase-0 key file.
- **Fix two grading mismatches before launch** or the automatic flow will look broken by your own grader: (a) `SPFM` merges your mechanism into any existing SPF record, but `gradeTxt` compares against the exact issued `spfValue` — relax SPF grading to mechanism-containment (`ip4:187.127.189.84` present in a valid `v=spf1` record); (b) verify the >255-char 2048-bit DKIM TXT survives GoDaddy's template engine as multi-string TXT — test with a throwaway GoDaddy domain the day the template deploys, before announcing anything.

**New files:** `src/domain/domain-connect.ts` (pure: apply-URL assembly from `urlSyncUX` + providerId/serviceId + record variables `%verifytoken%`/`%dkimp%` + `redirect_uri`/`state`, plus canonical-string builder), `src/ports/outbound/url-signer.ts`, `src/adapters/outbound/rs256-signer.ts`, `src/config/domain-connect.ts` (`readDomainConnectConfig(env)`: providerId, serviceId, key path, key label `_dck1`), `apps/admin-console/app/(admin)/domains/connect-button.tsx`, new `startDomainConnect` server action in `lib/actions.ts` (builds signed URL, sets CSRF cookie, `redirect(url)` — same pattern as `login`), `app/(admin)/domains/connected/page.tsx`, tests + matrix evidence.

**The self-hosted honesty note (put it in the docs):** a Domain Connect template is bound to one providerId and one signing key. Your `threadmail.space` template gives one-click to *this* install. Other self-hosting operators cannot reuse it — shipping the private key with the product is a non-starter, and a vendor-run signing relay is a phishing oracle plus a permanent hosted dependency that contradicts self-hosting (Plesk, the only at-scale precedent, chose unsigned `warnPhishing` and consequently lost GoDaddy and Cloudflare). The honest v1 story: **one-click is a per-operator feature** — a large self-hosting operator submits their own `their-domain.mail.json` (same easy review you just did); small installs get the excellent Phase-1 manual flow. Revisit shared-template key distribution only if a real fleet materializes, and ask the Domain Connect community Slack first — there is no public precedent.

**Effort:** 2–3 days code. **Lead time:** GoDaddy deployment 2–8 weeks (Phase 0). **Risks:** GoDaddy review pushback on the template; DKIM multi-string TXT handling; both burned down empirically, not built around.

### Phase 3 — API-connector fallback + the Entri question (defer; build only on demand)

**Recommendation: do not build token-paste as a general mechanism.** Zoho/Google/M365 never ask for registrar credentials — that pattern is exactly what Domain Connect exists to eliminate — and your platform is a single VPS with file-backed stores and no KMS: a compromised box holding pasted GoDaddy sso-keys (account-wide, unscoped) or Hostinger tokens (inherit *all* user permissions, including their VPS fleet) becomes a registrar-takeover pivot for every customer. Namecheap is a hard no regardless (`setHosts` replaces ALL records and can silently destroy records its own `getHosts` can't see).

**If a customer ever asks, the only acceptable shape is Cloudflare-only, use-and-discard (~2–3 days):**
- Cloudflare is the sole provider with per-zone "Edit zone DNS" tokens with expiry + IP-binding, and a pre-fillable creation deep link (caveat: `zoneId=all` only — UI copy must tell the user to narrow to one zone).
- Flow: deep-link to token creation → paste → validate scope (expect 403 on an unrelated-zone read) → `POST /zones/{id}/dns_records` for the 5 records (upserts, never replace-all) → run the grader → **discard the token from memory, never persist, never log** → show "you can revoke the token now" link.
- New: `DnsWriterPort` + `adapters/outbound/cloudflare-dns.ts`; token lives only in the request scope of one server action.
- Note the irony: Cloudflare is a Domain Connect provider — once your template is onboarded there (auto-ingest after one email), this path is redundant. That's the strongest argument for skipping it entirely.

**Entri buy-vs-build:** Entri Connect is the only turnkey way to cover the Namecheap/Wix/Squarespace/Hostinger majority automatically (~75% coverage claim, provider-login automation + Domain Connect). But: $249/mo minimum (600 connections/yr), cloud-only, per-vendor `applicationId`/secret, no self-host option — every self-hosted install would need its own subscription or a vendor proxy that defeats self-hosting. Verdict: **not now.** Revisit only if you launch a *hosted* SaaS tier where you (the vendor) centrally absorb the cost, and conversion data shows manual-flow drop-off worth >$3k/yr.

### Phase 4 — Polish and multi-tenant future (backlog)

- **Notifications:** email/webhook "your domain oxium.org is now verified" fired when the grader flips a registration to `verified` (small hook in `checkDnsRecords`' persist path; the admin-console poller already covers the in-app case).
- **Drift detection:** the `/domains` page already re-grades on every render — add a "records drifted since verification" banner state (e.g., customer's registrar overwrote SPF). No daemon needed yet; if you ever want unattended alerting, follow the `services/inbound-security/src/daemon.ts` composition pattern (`createIdentityDirectory` + File repos) rather than inventing a scheduler.
- **Multi-tenant/self-hosted one-click** (only if a fleet exists): per-operator templates as the documented path; template versioning lets `threadmail.space.mail` later grow `%mxhost%`/`%ip%` variables (Zoho proves signed variable MX targets are accepted at GoDaddy/IONOS) or adopt Plesk's `MX @ → mail.@` + `A mail → %ip%` trick — but note both change the record architecture and `gradeMx` expectations, so it's a product decision, not a template tweak.
- **Redirect relay** (`dc.threadmail.space/return?to=<install>`) only if per-install callbacks ever matter — it's an open-redirector-shaped service; constrain `to=` to registered installs.
- **DNSSEC/RDAP decoration** ("registered at X, DNS managed at Y" copy via `rdap.org`) — nice, cheap, third network call; do it when bored.

---

## 4. What I recommend we build first this week

**Monday morning (half day, highest leverage — the external clock):**
- [ ] Write `threadmail.space.mail.json` (fixed MX `mail.threadmail.space`, fixed `SPFM ip4:187.127.189.84`, variables only `%verifytoken%` + `%dkimp%` + DMARC value; `syncPubKeyDomain`/`syncRedirectDomain: threadmail.space`; `groupId`s; `essential: OnApply` on DMARC)
- [ ] Validate in the online editor (apex + subdomain), run `dc-template-linter`, open the Templates-repo PR with editor results
- [ ] Generate RS256 keypair; publish pubkey TXT at `_dck1.threadmail.space`; stash private key on the data volume (0600)
- [ ] Send onboarding emails: GoDaddy, Cloudflare, IONOS (ask explicitly about lead time and requirements)

**Monday–Thursday (Phase 1 code, TDD, in dependency order):**
- [ ] `services/identity-directory/src/domain/dns-provider.ts` + `tests/unit/dns-provider.test.ts` — pure NS→provider table (~10 providers + parking set), majority vote, deep-link templates
- [ ] `src/ports/outbound/repositories.ts` — add `nsRecords()` to `DnsVerifierPort`
- [ ] `src/adapters/outbound/node-dns.ts` — `resolveNs` implementation; `in-memory.ts` — `StubDnsVerifier.publishNs`
- [ ] `src/ports/outbound/domain-connect.ts` — `DomainConnectSettingsPort` (+ template-support check signature for Phase 2)
- [ ] `src/adapters/outbound/domain-connect-http.ts` — SSRF-guarded discovery fetch (https-only, public-IP check, JSON content-type, size cap, timeout, browser UA) + in-memory stub
- [ ] `src/application/identity-service.ts` — `detectDnsProvider(actor, domain)` (permission-gated, `Promise.allSettled`, DC settings > NS table); wire deps in `src/index.ts`; unit test with stubs
- [ ] `apps/admin-console/app/(admin)/domains/provider-badge.tsx` — badge + "Open your DNS settings at {provider}" deep-link button (prefer runtime `urlControlPanel`); wire into `page.tsx` `DomainView`
- [ ] `apps/admin-console/app/(admin)/domains/auto-recheck.tsx` — 30-line client poller (`router.refresh()` every 30s until `allVerified`, 30-min cap)
- [ ] Copy-all-records button next to `dns-records-table.tsx` (reuse `copy-button.tsx`)
- [ ] `apps/admin-console/test/domains-provider.test.tsx` — RTL + `expectNoA11yViolations`
- [ ] Append new test files as evidence to `SYS-FND-001` (+ relevant `UI-ADM-*`) in `docs/traceability/matrix.yaml`; run `pnpm verify`

**Friday demo:** type `oxium.org` → "GoDaddy detected" badge → deep link → paste records → chips flip green unattended. Ship it.

**Next sprint (while GoDaddy reviews):** Phase 2 code behind the live template-support 200-gate, plus the SPF containment-grading fix — so the Connect button materializes by itself the day GoDaddy says yes.

## 5. Open decisions for you

1. **Template identity:** register under `threadmail.space` (matches `syncPubKeyDomain` and the current install) or a product brand domain you'd keep if the platform gets a neutral name later? The providerId is conventionally your domain and is painful to change after provider onboarding. Decide before the Monday PR.
2. **Service ID naming:** `mail` vs `email` vs `hosting` — cosmetic, but it appears in the apply URL and provider consent UI. Pick once.
3. **Button state during the onboarding wait:** hide "Connect automatically" entirely until the 200-probe passes (my recommendation — avoids support tickets) or show it disabled as "coming soon"?
4. **Entri budget: recommend no** for now ($3k+/yr, cloud-only, anti-self-host). Say yes only if/when you run a hosted tier and manual-flow drop-off data justifies it.
5. **Cloudflare token-paste path: recommend skip** — Cloudflare will be covered by Domain Connect after one email, and its users handle the manual flow in 90 seconds. Build only if a paying customer explicitly asks before onboarding completes.
6. **DMARC policy in the template:** fixed `%dmarc%` variable vs fixed value mirroring `MAIL_DMARC_POLICY=quarantine` — a variable keeps env-config freedom, a fixed value is an easier review. Mild preference: variable for the value, fixed host, resolved in the online editor during Phase 0.
7. **Self-hosted positioning:** are you comfortable documenting one-click as a **per-operator feature** (each large operator submits their own template) rather than a product-inherent feature? Every alternative (shared key, signing relay) is either a security hole or a permanent hosted service contradicting the self-hosting pitch. I strongly recommend yes — and asking on the Domain Connect community Slack before ever revisiting.
8. **IONOS/Cloudflare timing:** send all three onboarding emails Monday (recommended — marginal cost is two emails) or GoDaddy-only until a non-GoDaddy customer shows up?
