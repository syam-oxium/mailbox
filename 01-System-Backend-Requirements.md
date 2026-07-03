# Standalone Email Platform (Workspace-class) — System & Backend Requirements Specification (SRS)

> *Scope note: this platform implements the top-tier feature set of a Google-Workspace-class email system as a standalone product with no runtime dependency on Google. It also delivers a first-class shared/team-mailbox application. See §1 and §2.5.*

> **Document 1 of 2.** This document specifies the **system, infrastructure, and backend** requirements for building and operating a **standalone, self-hosted email platform** (Workspace-class) on an organization's own custom domain, including a first-class team/shared-mailbox application. The companion document, *02 — Frontend UI/UX & Accessibility Requirements*, specifies the user-facing application layer that consumes the capabilities defined here.

---

## 0. Document Control

| Field | Value |
|---|---|
| Document title | Team Shared Mailbox — System & Backend Requirements Specification |
| Version | 2.3 (Draft for review) — adds **§11 Codebase Architecture & Folder Structure** (capability-aligned modular monorepo, hexagonal modules, on-prem deploy layout) and **§12 Engineering Practices & Coding Standards** (SOLID applied to this platform + DDD/hexagonal, security-by-design, resilience/idempotency, testing, CI/CD); Source Notes renumbered to §13. Builds on v2.2 (full conversion, CAP-CAL/CAP-CON). |
| Status | **DRAFT — not yet baselined.** Every requirement is `Proposed` until reviewed and signed off (see §13). |
| Primary audience | Workspace administrator, DevOps/IT, security & compliance owner, backend/integration engineers |
| Scope boundary | Mail transport, authentication, shared-mailbox architecture, security, compliance, administration, integration. **Excludes** the frontend application (see Document 2). |
| Authority of this doc | Requirements here take precedence over informal verbal scope. Conflicts are resolved by the change-control process in §13. |
| Currency note | Numeric limits, thresholds, and **external-receiver** requirements (e.g., bulk-sender rules) reflect the **2026** ecosystem and **change without notice**; figures marked `[VERIFY]` must be re-validated at implementation. Google/Workspace names appear only as **parity-target references** for capabilities we build ourselves (see §2.5). |

### 0.1 How to read a requirement

Every functional capability in §4 is specified with the **same eight-part structure**, because the user requirement was explicit: *objective → features → technology → technical dependencies → stack → how it all works together → results (categorized under each functionality) → acceptance criteria.*

```
CAP-XXX  Capability name
  ├─ Objective ............ why this exists / the outcome it must produce
  ├─ Features ............. the discrete functions delivered
  ├─ Technology ........... the underlying mechanism / protocol / service
  ├─ Technical deps ....... what MUST exist first (hard prerequisites)
  ├─ Stack ................ the concrete components/records/services involved
  ├─ How it works together  the end-to-end flow tying the pieces into a result
  ├─ Results (categorized)  outcomes grouped by class: Functional / Security /
  │                          Compliance / Operational / Deliverability / Cost
  └─ Acceptance criteria .. the testable conditions that prove "done"
```

### 0.2 Requirement keyword convention (RFC 2119 style)

- **MUST / MUST NOT** — mandatory. Non-negotiable for go-live.
- **SHOULD / SHOULD NOT** — strongly recommended; deviation requires a logged justification.
- **MAY** — optional / situational.

### 0.3 Requirement ID scheme

`SYS-<DOMAIN>-<n>` where `<DOMAIN>` ∈ {FND (Foundation), TRN (Transport/Routing), AUTH (Email Authentication), SMB (Shared Mailbox), SEC (Security & Access), CMP (Compliance), ADM (Administration), INT (Integration/Migration), NFR (Non-functional)}.

---

## 1. Objective & Purpose

> **v2.0 reframing (read first).** Earlier versions of this document specified a team mailbox **built on Google Workspace**. This version specifies a **standalone, fully-fledged email platform that we build and operate ourselves** — our own equivalent of what Google Workspace / Microsoft 365 *is* — implementing the **top-tier (Enterprise-Plus-class) feature set** with **no runtime dependency on Google or any other provider**. Google product names that survive in this document are retained **only as familiar reference points** for a capability **we implement ourselves**; §2.5 gives the authoritative Google-name → our-component mapping, and the feature capabilities (§4) describe what we must build. The team/shared mailbox becomes **one application of the platform**, not the whole product.

### 1.1 Product objective
Build a **self-hostable email platform product** — a deployable web application an organization installs **on its own premises** (its servers/infrastructure) to run mail **on its own single domain**. The product is **sold once as a perpetual license** (no monthly subscription) and is **configured by the deploying organization** to its own requirements. Each deployment serves **one organization**: it provisions mailboxes **only on that organization's domain** (e.g., `name@acme.com`); it does **not** mint free/public mailboxes for outsiders. Every deployment is governed by a **bootstrapped super-admin** (§2.3). The product owns the **entire stack** (transport/MTAs, mailbox storage, folders, client access, authentication, anti-abuse/spam, encryption, compliance, identity/directory, admin control plane) with **no runtime dependency on Google or any other provider**, and delivers the **complete day-to-day mail feature set** of a high-end Gmail-Business/Workspace-class service (**CAP-MBX, §4.14**) plus a first-class shared/team-mailbox application.

**Deployment & commercial model (normative).**
- **On-premises / self-hosted**: the organization runs the software on infrastructure it controls. *(A hosted option is not assumed; the design target is on-prem.)*
- **One organization per deployment**: single-tenant by install (resolves fork F3). No cross-org multi-tenancy is required inside one deployment.
- **Own domain only**: mailboxes exist solely on the organization's verified domain(s).
- **One-time perpetual license** (not subscription): licensing/activation, not recurring billing (see WAM-14, converted to *Licensing & Activation*).
- **Configurable to the organization's demands**: feature toggles, policies, branding, sending mode (direct vs relay/smart-host), retention, security — all admin-configurable per deployment.

### 1.2 Why this is hard — and the one problem that dominates everything (critical framing)
Two truths must anchor every decision in this document:

1. **Building the software is the *easy* part; earning the right to be delivered is the hard part.** Open-source stacks already prove the mechanics (MTA, IMAP, webmail, DKIM signing, anti-spam) are a solved problem. What no software can hand you is **sender reputation** at the receivers you don't control. A brand-new platform **starts with zero reputation**, and the large receivers (Gmail, Outlook, Yahoo, iCloud) decide what they accept based on **reputation, not on any grantable "authority."** As of late 2025/2026 they issue **permanent SMTP-level rejections** (not just spam-foldering) for mail that fails authentication or looks untrusted. **This — not features — is the central risk of the whole project**, and it is specified as its own capability, **CAP-REP (§4.13)**, with a dedicated critical analysis. (See also the answer to the "authority to send" question in §4.13.)
2. **We are replicating, not renting.** Every capability that Google "just provides" (the archival/eDiscovery vault, the reputation dashboard, the attachment-detonation sandbox, the directory/SSO, the admin console, the spam ML) is now **something we design, build, run, and are accountable for**. That multiplies scope by an order of magnitude and shifts the work from *configuration* to *engineering and operations*. §1.4 states this honestly.

Within the feature set, the **shared-mailbox application** (collision-free, accountable team handling) remains the highest-value *product* capability, and the **email-authentication + reputation** stack (§4.3 + §4.12) remains the **existential** *delivery* capability without which nothing else matters.

### 1.3 Definition of success
The platform is successful when **all** of the following hold simultaneously:
1. Mail **sent to external providers reliably reaches the inbox, not spam, and is not SMTP-rejected** (reputation + authentication correct) — *the make-or-break dimension*.
2. Mail addressed to platform users is **received, validated, filtered, and stored** correctly (transport + inbound correct).
3. Shared/team items are **visibly owned** with **no collisions or silent drops** (application correct).
4. Access and data are **secured and encrypted** to policy (security correct).
5. Mail is **retained, discoverable, and auditable** to legal obligation (compliance correct), using **our** archival system.
6. The whole platform is **operable, observable, and administrable** by a (self-bootstrapped) super-admin and delegated admins (operations correct).
7. The platform **stands alone** — no required runtime call to Google/Microsoft to send, receive, authenticate, store, or administer (independence correct).

**Dimension 1 is the one most likely to fail and the hardest to fix; treat it as the program's primary risk, not an afterthought.**

### 1.4 Honest scale assessment (critical, non-negotiable to acknowledge)
Replicating the top tier of Google Workspace is equivalent to building a product in the class of **Proton Mail, Fastmail, Zoho Mail, or Microsoft Exchange Online** — each the work of **substantial engineering teams over years**, plus **ongoing 24/7 operations** (mail is real-time, abuse is adversarial, and reputation must be defended continuously). This document scopes the *requirements* honestly and completely; it does **not** pretend the result is a weekend build. Where a capability is genuinely enormous to build well (spam ML, global anti-abuse, multi-region storage, the reputation problem), the document says so and offers the **pragmatic build-vs-adopt fork** rather than implying parity with Google on day one. Pretending otherwise would be the least useful thing this specification could do.

---

## 2. Scope

### 2.1 In scope — the platform we are building
This platform implements the **top-tier feature set** end-to-end. All of the following are **in scope** and specified in §4:
- **Mail transport infrastructure (our MTAs):** outbound + inbound SMTP, queuing, routing, TLS, the sending/receiving servers themselves (**CAP-MTA, §4.12** — new).
- **Custom-domain onboarding** owned by us: **our** domain-ownership verification (our token, our verifier — not Google's), MX pointing at **our** servers, and the full email-authentication stack we both **publish and verify** (SPF, DKIM signing/verification, DMARC, MTA-STS, BIMI, ARC).
- **Sender reputation & deliverability authority (CAP-REP, §4.13** — new): the system and operating practice that earns and defends inbox placement at external receivers — the answer to "how do we get the authority to send."
- **Complete end-user mail feature set (CAP-MBX, §4.14** — new, all MUST): mailbox, the full folder/label model (system folders + **custom/nested folders** + multi-label tagging), compose/reply/forward, drafts, **scheduled send, undo send**, templates, threading, stars/flags, snooze, search + filters/rules, **signatures, vacation responder**, contacts/global-address-list, calendar, and multi-client access (webmail + IMAP/POP/SMTP + mobile + API) — i.e., **parity with high-end Gmail-Business/Workspace**.
- **Shared/team mailbox application** (collision detection, assignment, notes) as a first-class platform feature.
- **Mailbox storage & client access:** the mailbox datastore, plus IMAP/POP/SMTP-submission and webmail/API access — **our** implementations.
- **Identity & directory:** our user/identity store, authentication (2SV/passkeys), SSO/SAML, SCIM/directory-sync — **our** equivalents of Google's identity stack.
- **Security & access control:** 2-step verification, phishing-resistant keys, conditional/context-aware access, OAuth, **our** anti-spam/phishing/malware engine, DLP, encryption (TLS, at-rest, S/MIME, and a client-side/end-to-end option).
- **Compliance:** **our** archival/retention/legal-hold/eDiscovery system (the "Vault" equivalent), audit logging, compliance footers.
- **Administration / control plane:** **our admin console** with the bootstrapped super-admin model (§2.3), org/OU structure, provisioning, delegated-admin roles, endpoint posture, log search/message tracing, security center, reporting.
- **Outbound deliverability operations** (CAP-DEL): our reputation/spam-rate/feedback monitoring (our equivalent of Postmaster-Tools-style insight, since no external provider gives it to us for our own platform).
- **Inbound validation, filtering, quarantine & threat detection** (CAP-INB): **our** spam/phishing/malware pipeline, sandboxing, quarantine, and inbound retention.
- **Migration & integration:** importing mail from other systems into ours; our public API; our SMTP relay/submission for apps; CRM/helpdesk integration patterns.
- **Billing & subscription administration** *(moved in from out-of-scope)*: license/seat/subscription management for organizations using the platform (relevant if multi-tenant; see §2.3 forks).
- **Infrastructure, network & endpoint design for mail** *(moved in from out-of-scope)*: the server, IP-allocation, reverse-DNS/PTR, network, and deliverability-infrastructure decisions — because we now own the infrastructure, these are **core**, not peripheral.
- **Non-functional requirements:** throughput, scalability, reliability/uptime, observability, security posture, and reputation/deliverability SLOs.

### 2.2 Out of scope (now genuinely peripheral)
*The first three previously-out-of-scope items have been moved INTO scope (§2.1): frontend (covered in Document 2, in scope as a separate doc), billing administration, and infrastructure/network/endpoint design. What remains out of scope:*
- **The frontend application's pixel-level visual design comps** — requirements and accessibility are in **Document 2** (in scope); final brand/visual identity is a design-phase deliverable.
- **Non-email productivity apps** (documents/sheets/meet-style collaboration) — unless/until explicitly added; this spec is the **email platform**.
- **Third-party commercial negotiation** (data-center contracts, registrar/reseller deals) — a procurement activity, not a system requirement (though the *technical* requirements they fulfill, e.g., clean IP allocation, are in scope).
- **Building a public marketing-email/ESP product** as a separate offering — only the platform's own transactional/business sending and its authentication/reputation are in scope.

### 2.3 Assumptions & the bootstrapped super-admin model
- **DNS control:** each onboarded organization **owns or controls the DNS** for its domain (can publish our verification TXT, MX, SPF, DKIM, DMARC, MTA-STS, BIMI records). *Blocking if false — see §9 (Open Questions).* **Note:** DNS is a neutral global system; relying on DNS is **not** a Google dependency — the records simply point at, and authenticate for, **our** servers.
- **No pre-existing super-admin (critical change):** unlike a Google tenant, **there is no super-admin handed to us**. The platform **bootstraps its first super-administrator at install/genesis** — *the person who stands up the system becomes the initial super-admin* — and thereafter **super-admin is a grantable role**: any existing super-admin can elevate another account, and (per least-privilege) can create scoped delegated admins. This **genesis-and-delegation model**, and the **admin console** that exposes it, are first-class requirements (**CAP-WAM** + new requirements in §4.13 / §2.3-driven acceptance criteria). There is no external identity provider we depend on for the root of trust; **we are the root of trust**.
- **Resolved architectural forks (settled by the on-prem, single-org, one-time-license model):**
  - **(F1) Open vs closed → HYBRID (settled).** **Internal** mail (user@org → colleague@org, both on the same deployment) is **closed** — the deployment is both sender and receiver, so it is fully under the org's control with **no external-reputation problem**. **External** mail (user@org → someone on Gmail/Outlook) is **open** and subject to receiver reputation — but per §4.13 this is now a **scoped, per-organization, tractable** problem (legitimate low-volume business mail from the org's own established domain), with a **configurable relay/smart-host escape hatch**.
  - **(F2) Own-IP vs relay → CONFIGURABLE per deployment (settled as a product feature).** The product MUST support **both** outbound modes and let each organization choose: **direct send** from its own MTA/IP (org owns its reputation) **or** **relay/smart-host** through an established service or the org's existing corporate gateway (borrows reputation). *Recommended default for reliable external deliverability is relay/smart-host* (see §4.13 critical note — many on-prem IPs are pre-distrusted).
  - **(F3) Single-org vs multi-tenant → SINGLE-ORG per deployment (settled).** One install = one organization = one domain root of administration. No in-deployment multi-tenancy required. *(If a hosted/multi-tenant edition is ever wanted, it is a separate future scope.)*
  - **(F4) Scale → per-organization (modest, settled relative to a public provider).** Sizing targets one organization's mailbox count and its own business send volume — **not** a public-provider scale — which materially shrinks infra, IP, and warming requirements.

### 2.4 Constraints
- All figures marked `[VERIFY]` are time-sensitive and must be confirmed at build time.
- **The reputation constraint is physics, not configuration:** no amount of correct engineering forces an external receiver to trust a new sender immediately; warming and trust-building take **weeks to months** and are **partly outside our control** (CAP-REP).
- **Enforcement constraint:** external receivers now **reject** (not just spam-folder) non-compliant mail at the SMTP level — our authentication and hygiene must be correct from first send.

### 2.5 Authoritative terminology map — Google name → our component (NEW)
Where a Google product name appears in this document, it denotes **a capability we build ourselves**, per this table. **This mapping is normative**: read every retained Google name as its right-hand-column equivalent.

| Google reference (familiar name) | Our component (what we build) | Capability |
|---|---|---|
| Google Workspace / Gmail (the service) | **Our email platform** (MTAs + storage + clients + control plane) | All |
| Google's mail servers / Gmail SMTP | **Our MTAs** (outbound/inbound SMTP, queue, router) | CAP-MTA |
| Google-provided verification TXT | **Our verification token + verifier service** | CAP-FND |
| Google as the sender getting inbox trust | **Our reputation system + sending IPs/domains** | CAP-REP |
| Google Postmaster Tools | **Our deliverability & reputation telemetry** (we instrument our own sends; for external receivers we ingest DMARC/FBL/blocklist signals) | CAP-DEL |
| Gmail spam filter / Security Sandbox | **Our anti-spam/phishing/malware engine + attachment sandbox** | CAP-INB |
| Google Vault | **Our archival, retention, legal-hold & eDiscovery service** | CAP-CMP |
| Google Admin console | **Our admin console / control plane** | CAP-WAM |
| Context-Aware Access | **Our conditional/context-aware access engine** | CAP-SEC |
| Google Cloud Directory Sync (GCDS) / SSO | **Our directory-sync + SSO/SAML/SCIM** | CAP-ADM |
| Client-Side Encryption (CSE) | **Our client-side/end-to-end encryption option** | CAP-SEC |
| Data Migration Service / GWMME | **Our mail-import/migration service** | CAP-INT |
| Gmail API / SMTP relay | **Our public API + SMTP submission/relay** | CAP-INT |
| Vault "Comprehensive Mail Storage" | **Our complete-capture mail journaling** | CAP-CMP |
| Google Calendar | **Our calendar & scheduling service** (CalDAV/iCalendar-class) | CAP-CAL |
| Google Contacts / Directory | **Our contacts & address-book service** (CardDAV-class) + directory-backed global address list | CAP-CON |

> **Conversion status (v2.2).** ✅ **Complete.** Every capability's prose has been converted to our-component terms: CAP-TRN, CAP-AUTH, CAP-SMB (reframed from "choose a Google product" to "build our native shared mailbox"), CAP-SEC, CAP-CMP, CAP-ADM, CAP-INT, CAP-DEL, CAP-INB, CAP-WAM, plus the architecture diagram, NFR table, results matrix, risk register, build sequence, open questions, and DoD. The **only** Google/Microsoft names that remain are intentional and fall into four classes: **(1)** this §2.5 mapping table (by design); **(2)** **external receivers** we send *to* (Gmail, Outlook, Yahoo, Microsoft, iCloud) — interop reality, not a dependency; **(3)** **optional external signals** an org *may* use (Gmail Postmaster Tools, Microsoft SNDS, Yahoo FBL) — explicitly never required; and **(4)** **parity-target / historical-contrast references** ("what this replaces", "Workspace-class", scale comparisons to Proton/Fastmail) and research provenance in §13. New full capabilities **CAP-CAL (§4.15)** and **CAP-CON (§4.16)** added for calendar and contacts.

---

## 3. System Context & High-Level Architecture

### 3.1 Layered model
The system is a **stack of dependent layers**. Each layer is a hard prerequisite for the ones above it. This ordering is itself a requirement (§9 sequencing).

```
┌─────────────────────────────────────────────────────────────┐
│ L6  Application / Workflow layer (Document 2 + 3rd-party)    │  ← consumes APIs
│      shared-inbox UX, assignment, collision detection,       │
│      analytics, SLAs                                         │
├─────────────────────────────────────────────────────────────┤
│ ADMIN MODULE (CAP-WAM) — control plane spanning L0–L6:       │
│   Directory · Roles/IAM · Mail policy · Deliverability ·     │
│   Inbound security/quarantine · Security center · Auth/      │
│   access · Compliance/Archival · DLP · Devices · Reporting · │
│   Apps/relay · Licensing · (app-admin)                      │
├─────────────────────────────────────────────────────────────┤
│ L5  Compliance & governance (archival, audit, DLP, footers, │
│      inbound retention)                                      │
├─────────────────────────────────────────────────────────────┤
│ L4  Security & access (2SV, ctx-access, OAuth, encryption) + │
│      INBOUND threat detection/quarantine (CAP-INB)          │
├─────────────────────────────────────────────────────────────┤
│ L3  Shared-mailbox architecture (group / delegation /        │
│      native shared inbox / aliases / 3rd-party)             │
├─────────────────────────────────────────────────────────────┤
│ L2  Email authentication & deliverability                    │
│      (SPF · DKIM · DMARC · MTA-STS · BIMI · ARC)            │
│      + OUTBOUND deliverability/reputation (CAP-DEL):         │
│        our telemetry · spam-rate · warming · suppression   │
├─────────────────────────────────────────────────────────────┤
│ L1  Mail transport & routing (MX → our MTA, routing rules)  │
│      + INBOUND validation on receipt (CAP-INB)              │
├─────────────────────────────────────────────────────────────┤
│ L0  Identity & domain foundation                             │
│      (domain verification, feature modules, OUs, users)     │
└─────────────────────────────────────────────────────────────┘
```

> **Reading the additions:** CAP-DEL is the *continuous operation* of L2 on the **outbound** side (authentication makes mail valid; deliverability keeps it inboxed). CAP-INB spans **inbound** L1→L5 (validate on receipt → filter/quarantine → retain). CAP-WAM is the **cross-cutting control plane** (our admin console) by which every layer is configured, monitored, and governed.

### 3.2 Trust boundaries
- **DNS** is an external trust anchor: whoever controls DNS controls mail routing and authentication. DNS access MUST be restricted and change-controlled.
- **Our MTA** holds DKIM private keys and (for non-CSE mail) can read message content at rest. This is acceptable for most data classes but **not** for content requiring zero-platform-access (→ CSE, §4.5).
- **Third-party shared-inbox tools** authenticate via OAuth and receive broad mailbox scopes; they become part of the trust boundary and MUST be assessed (§4.5, §4.8).

### 3.3 Actors
| Actor | Role in the system |
|---|---|
| Super administrator | **Bootstrapped at genesis** (first person to set up the system) = the root of trust; owns the platform, DNS coordination, and security policy; super-admin is thereafter a grantable role. No external IdP/provider is the root of trust — we are. |
| Delegated admin (Help Desk / Groups / Archival) | Scoped operational administration |
| Team member / agent | Reads and responds to the shared address |
| Supervisor / team lead | Oversees assignment, SLAs, reporting |
| Compliance/legal officer | Sets retention, places holds, runs eDiscovery |
| External sender/recipient | Counterparty whose mail must authenticate and deliver |
| Integrated system (CRM, app, printer) | Sends/receives programmatically via API/relay |

---

## 4. Functional Requirements

> Each capability below follows the eight-part structure from §0.1. Requirements are numbered and carry MUST/SHOULD/MAY.

---

### 4.1 CAP-FND — Identity & Domain Foundation (Layer L0)

**Objective.** Establish a verified custom-domain identity on **our platform**, the **bootstrapped root of trust** (genesis super-admin), and the org/OU structure that gates every downstream feature — all without a third-party provider as the authority.

**Features.**
- Domain ownership verification **issued and checked by our platform**.
- **Genesis super-admin bootstrap** + grantable super-admin role (no inherited Google admin).
- Feature-module enablement (we build the full top-tier set; "tiers" become internal feature flags, not purchased SKUs).
- Organizational Units (OUs) and configuration groups for policy targeting.
- User (mailbox) provisioning model in **our** directory.

**Technology / mechanism.**
- **Verification (de-Googled):** **our platform generates a unique verification token**; the domain owner publishes it as a **TXT record** (or a CNAME/HTML-file/meta-tag alternative we define) in their DNS; **our verifier service** polls DNS and confirms control before we activate mail or generate DKIM keys for that domain. The mechanism is identical in spirit to Google's, but **we are the issuer and verifier** — there is no call to Google. DNS itself is a neutral global system, not a dependency on any provider.
- **Genesis super-admin:** at install, the platform creates **no default credentials**; the **first account to complete secured setup becomes super-admin** (root of trust). Super-admin is thereafter **grantable** (an existing super-admin elevates another) and delegable into least-privilege scoped roles (CAP-WAM). We hold the root of trust — not an external IdP.
- **Feature modules (not paid tiers):** because we are building the **top-tier (Enterprise-Plus-class) feature set**, capabilities that Google gates behind paid tiers (archival/Vault-equivalent, DLP, client-side encryption, sandbox, context-aware access) are **all in scope and enabled by internal configuration**, applied per-OU/role. The table below is retained as a **feature-availability map** (what we build), not a price list.
- **OUs:** a hierarchical tree; settings inherit parent→child and can be overridden per node. **Configuration groups** apply policy across OUs and **override OU settings** when both target a user.

**Technical dependencies.**
- DNS publish access for each onboarded domain (TXT/CNAME). *Blocking if absent.*
- The platform's **identity/directory service** (CAP-ADM) online to hold the genesis super-admin and users.
- **No dependency** on Google/Microsoft for verification, activation, or the root of trust.

**Stack.**
- The domain owner's DNS zone (registrar or DNS host) — neutral, not provider-locked.
- **Our verifier service** + **our admin console** (`admin.<ourplatform>`).
- **Our identity/directory store** (users, roles, OUs).

**How it works together.** Genesis super-admin is bootstrapped → super-admin adds a domain → our platform issues a token → owner publishes the TXT → our verifier confirms → the domain is activated on our MTAs and DKIM keys are generated (CAP-AUTH) → super-admin defines the OU tree and provisions users → feature modules are enabled per policy. **Verification + genesis super-admin together are the keystone: without them, no trusted domain and no root of administration.**

**Feature-availability map (what we build — top-tier set; retained from the tier table, reframed) `[VERIFY/own-design]`.**

| Feature module | In our platform? | Notes (our implementation) |
|---|---|---|
| Core mail (send/receive/store) | ✅ Always | CAP-MTA + storage |
| Per-mailbox storage quota | ✅ Configurable | We set quotas; not a pooled-license construct |
| Archival / retention / eDiscovery (Vault-equiv) | ✅ Top-tier | **Our** archival service — CAP-CMP |
| DLP | ✅ Top-tier | **Our** content-inspection engine — CAP-SEC |
| Client-side / end-to-end encryption | ✅ Top-tier | **Our** CSE/E2EE option — CAP-SEC |
| S/MIME | ✅ Top-tier | **Our** S/MIME handling — CAP-SEC |
| Attachment sandbox | ✅ Top-tier | **Our** detonation sandbox — CAP-INB |
| Context-aware / conditional access | ✅ Top-tier | **Our** access engine — CAP-SEC |
| Security center / investigation | ✅ Top-tier | **Our** security console — CAP-WAM |

> The previous Google **price/tier** table (Business Starter→Enterprise Plus, $7–$22, pooled storage) is **removed as a purchasing construct** — we are not buying Workspace. It is preserved in version history only as the *feature-parity target*; our deliverable implements the **Enterprise-Plus-equivalent** column.

**Critical notes.**
- **Storage is pooled** org-wide, not a hard per-user box. Plan aggregate, not per-seat.
- Business Starter/Standard/Plus are capped at **300 users `[VERIFY]`**; Enterprise has no min/max.
- **Enable the archival service from the start** if any regulatory obligation is plausible — retrofitting retention after data has already been purged is impossible, so don't discover the gap after the fact.

**Results (categorized).**
- *Functional*: A live tenant capable of creating mailboxes and groups on the custom domain.
- *Security*: Policy can be scoped precisely via OUs/groups (least-privilege foundation).
- *Compliance*: Tier choice pre-determines whether retention/eDiscovery is even possible.
- *Cost*: License count = **named mailboxes only**; aliases and groups are free, materially lowering cost.
- *Operational*: A single console of administration.

**Acceptance criteria.**
- `SYS-FND-001` (MUST) Domain verified; Admin console shows "verified."
- `SYS-FND-002` (MUST) Selected tier documented with justification mapping each required §4.5–4.6 feature to its tier gate.
- `SYS-FND-003` (MUST) OU tree and configuration-group strategy documented before user creation.
- `SYS-FND-004` (SHOULD) A super-admin break-glass account exists, secured with phishing-resistant 2SV (§4.5), and is excluded from automated deprovisioning.

---

### 4.2 CAP-TRN — Mail Transport & Routing (Layer L1)

**Objective.** Cause inbound mail for the org's domain to be delivered into **our mailbox store** (via our receiving MTA, CAP-MTA), and provide controlled mail-flow (split/dual/catch-all/footer) for hybrid, archival, and compliance scenarios — all in **our routing engine**.

**Features.**
- Inbound routing via MX pointing at **our receiving MTA**.
- Org-wide base routing rules and per-OU/group routing rules (**our routing engine**).
- Dual delivery, split delivery, catch-all, header/footer injection, TLS enforcement, reject rules.

**Technology / mechanism.**
- **MX records**: DNS records naming the mail-exchange host. The org publishes an MX pointing at **our platform's receiving MTA hostname** (e.g., `mail.<org-domain>` → our MTA, or our published MX host). Lower priority number = tried first; we can run multiple MX hosts for HA. *(There is no `smtp.google.com` here — MX points at infrastructure we operate.)*
- **Routing engine (ours)**: org-wide base rules (lower precedence) + specific rules targetable by OU/group. Rules can **modify envelope recipient, add headers, append footers, require TLS, reroute, or reject** — implemented in our delivery pipeline.
- **Dual delivery**: deliver to **our mailbox store** *and* copy to a second server (archiving/monitoring). **Split delivery**: route some recipients to our store and others to an external/legacy system (hybrid/migration).
- **Catch-all**: route mail to unrecognized addresses on the domain to one designated mailbox.

**Technical dependencies.**
- CAP-FND verified domain (MX edits take effect once our MTA is the authoritative target).
- CAP-MTA (the receiving MTA the MX points at).
- Removal of **legacy MX records** from any previous provider — *leftover MX is the most common cause of mysteriously split/lost mail.*

**Stack.**
- The org's DNS zone MX records (pointing at our MTA).
- **Our admin console → Mail routing** (base rules / specific rules / external hosts for split/dual).
- Our delivery pipeline (CAP-MTA).

**How it works together.** A remote sender resolves the domain's MX → connects to **our receiving MTA** → our MTA accepts → **our routing engine** evaluates rules (in precedence order) → message is delivered to our store, copied (dual), split, footered, or rejected per policy. **MX is the on-ramp to our infrastructure; routing rules shape the lanes.**

**Critical notes.**
- MX changes propagate typically **30–60 min** (worst case 48–72 hrs). Start TTL at **3600s**, raise to **86400s** once stable.
- Routing-rule changes should apply quickly in our engine (no Google-style 24h lag), but design for eventual consistency across nodes.
- Footers/headers added by routing **after** our DKIM signing are fine; a *downstream* gateway that mutates the body **after** signing will break DKIM (§4.3) — sequence matters.

**Results (categorized).**
- *Functional*: Domain reliably **receives** mail into our store; misaddressed mail is captured (catch-all) rather than bounced.
- *Operational*: Hybrid coexistence (split) and archival/monitoring (dual) enabled for migration windows.
- *Compliance*: Org-wide disclaimer footers; enforced-TLS lanes for sensitive partners.
- *Deliverability*: Correct MX is precondition for inbound; not sufficient alone (see §4.3).

**Acceptance criteria.**
- `SYS-TRN-001` (MUST) MX points at **our receiving MTA**; **all** legacy/non-platform MX removed; verified via `dig MX` / MX lookup tool.
- `SYS-TRN-002` (MUST) Inbound test mail from an external domain arrives in the target mailbox within propagation window.
- `SYS-TRN-003` (SHOULD) Catch-all (or explicit reject) policy defined for unrecognized recipients.
- `SYS-TRN-004` (MAY) Dual/split routing documented if a coexistence or archival requirement exists.

---

### 4.3 CAP-AUTH — Email Authentication & Deliverability (Layer L2) — **CRITICAL**

**Objective.** Make outbound mail from the domain **provably authentic** so it reaches inboxes (not spam) and **cannot be trivially spoofed**. This is the non-negotiable foundation of deliverability and brand protection.

**Features.**
- SPF (authorized-sender IP policy).
- DKIM (cryptographic message signing).
- DMARC (alignment policy + reporting that binds SPF/DKIM to the visible From).
- MTA-STS (enforced inbound TLS).
- BIMI (verified brand logo/checkmark).
- ARC (authentication preservation across forwarders).

**Technology / mechanism.**
- **SPF (Sender Policy Framework)** — a single root **TXT** record listing authorized senders for the domain. For mail sent from our platform's MTA the org publishes our sending mechanism — e.g., `v=spf1 include:_spf.<our-platform> ~all` (or `ip4:`/`ip6:` of the deployment's egress IPs for an on-prem direct-send install; or the relay's include if relay mode, F2). Receiver checks the *connecting server's IP* against the list. `~all` = softfail, `-all` = hardfail. **Exactly one SPF record per domain**; additional senders (CRM, helpdesk, relay) MUST be merged as additional `include:`/`ip4:` mechanisms. Hard limit of **10 DNS lookups** — deep nesting causes `PermError`. **SPF breaks on forwarding** because the relaying IP differs from the origin.
- **DKIM (DomainKeys Identified Mail)** — asymmetric signing, **performed by our MTA**. In **our admin console → DKIM key management**, the platform **generates a key pair** (**2048-bit** preferred; 1024-bit only if DNS can't hold the longer value). **Our MTA holds the private key** and signs every outbound message; the org publishes the **public** key as a TXT at `<selector>._domainkey.<domain>` (our chosen selector). Receivers fetch the public key and verify the signature → proves the message was **not altered in transit** and genuinely originates from the domain. **Enable signing** in our admin console after the record is published. **DKIM survives forwarding** → it is the resilient backbone of DMARC.
- **DMARC** — a TXT at `_dmarc`: `v=DMARC1; p=none; rua=mailto:dmarc@<domain>; ruf=mailto:forensics@<domain>; pct=100; adkim=s; aspf=s`. Binds SPF/DKIM results to the **visible From** domain (*alignment*) and instructs receivers on failure: `p=none` (monitor), `quarantine` (spam), `reject` (block). DMARC **passes if either SPF or DKIM passes *with alignment***. `rua` = aggregate reports; `ruf` = forensic. **Our deliverability telemetry (CAP-DEL) ingests these reports.**
- **MTA-STS (RFC 8461)** — requires inbound mail over authenticated, encrypted TLS, defeating downgrade/MITM. The org publishes an `mta-sts.txt` **policy file** (`version: STSv1`, `mode: testing|enforce`, `mx:` = our MTA hostnames, `max_age`) over **HTTPS** at `mta-sts.<domain>`, a `_mta-sts` TXT (`v=STSv1; id=...`), and an optional `_smtp._tls` **TLS-RPT** record for daily failure reports.
- **BIMI** — displays the brand logo (and, with a VMC, a verified checkmark) beside authenticated mail at supporting receivers. **Requires DMARC at `quarantine` or `reject` with `pct=100`**, an **SVG Tiny PS** logo on HTTPS, and a **VMC** (Verified Mark Certificate — needs a registered trademark; 6–12 mo) or **CMC** (Common Mark Certificate — logo in public use ≥12 mo, no trademark, but **no** blue checkmark). Published at `default._bimi`.
- **ARC (RFC 8617)** — preserves upstream authentication results across intermediaries so legitimate forwarding doesn't fail DMARC. **Our receiving MTA applies/validates ARC** on inbound mail.

**Technical dependencies.**
- CAP-FND verified domain (DKIM key generation requires it).
- CAP-TRN correct MX (mail must flow before authentication is meaningful).
- DKIM **must be enabled before** DMARC enforcement is raised, or legitimate mail fails.
- BIMI **depends on** DMARC at enforcement (`quarantine`/`reject`).
- A **monitored mailbox** for `rua`/`ruf` reports.

**Stack.**
- DNS TXT records: root SPF, `<selector>._domainkey` DKIM, `_dmarc` DMARC, `_mta-sts` + `_smtp._tls`, `default._bimi`.
- An HTTPS endpoint hosting `mta-sts.txt` and the BIMI SVG.
- **Our admin console → DKIM key management** (generate/rotate keys, enable signing).
- **Our deliverability telemetry (CAP-DEL)** ingesting DMARC reports.

**How it works together (the chain).**
```
MX        → mail can arrive (at our MTA)
SPF       → "these IPs may send for us"            (breaks on forwarding)
DKIM      → "this message is intact and ours"      (survives forwarding)
DMARC     → "bind SPF/DKIM to the From; on fail,   (enforcement + visibility)
             quarantine/reject; report to us"
MTA-STS   → "accept inbound only over enforced TLS" (anti-downgrade)
BIMI      → "show our verified logo on authentic    (brand trust)
             mail" (requires DMARC enforcement)
ARC       → "preserve auth across forwarders"       (prevents false DMARC fails)
```
Each is weaker alone: **DMARC without DKIM is fragile** (forwarding breaks SPF-only), **DKIM without DMARC has no enforcement**, **SPF without DMARC doesn't protect the visible From**. The resilient core is **DKIM + DMARC**.

**Bulk-sender mandate at external receivers (critical, non-optional `[VERIFY]`).** This is **interop reality, not a Google dependency**: when our platform sends to external mailbox providers, those providers enforce sender rules we must meet. Gmail/Yahoo/Microsoft require **all** senders to set up **SPF or DKIM**; senders of **>5,000 messages/day** must set up **SPF and DKIM and DMARC**, include **one-click unsubscribe (RFC 8058)** for promotional mail, and **keep the user-reported spam-complaint rate below 0.30%** (aim < 0.1%). Major receivers now issue **permanent SMTP rejections** for non-compliant mail (Gmail since late 2025; Microsoft `550 5.7.515`; Yahoo aligned). **Our platform must produce compliant mail by default; treat SPF+DKIM+DMARC as mandatory regardless of volume.** (Reputation/monitoring is CAP-REP/CAP-DEL.)

**Critical notes / gotchas.**
- Editing the DKIM TXT value, wrong selector, or a DNS host that **escapes/quotes** the long key (e.g., some Cloudflare configs) silently breaks signing.
- Multiple SPF records = invalid; the >10-lookup limit is easy to hit with several integrators.
- DMARC must be **staged**: after SPF/DKIM are stable, start `p=none`, read reports, then `quarantine`, then `reject`. Jumping to `reject` blocks legitimate mail you didn't know about (forgotten senders).
- **Authentication ≠ inbox placement.** Reputation, list hygiene, complaint rate, and engagement still govern placement (CAP-REP); filters bite **well below** published limits.

**Results (categorized).**
- *Deliverability*: Authenticated mail is **eligible** to reach inboxes; bulk-sender compliance avoids external rejections.
- *Security*: Spoofing of the domain is blocked at receivers (DMARC reject); inbound is encrypted (MTA-STS).
- *Brand*: Verified logo/checkmark (BIMI) increases trust and reduces phishing success.
- *Operational*: DMARC `rua` reports give continuous visibility into who sends as the domain (shadow-sender discovery).
- *Compliance*: Demonstrable anti-spoofing posture supports security audits.

**Acceptance criteria.**
- `SYS-AUTH-001` (MUST) Single valid SPF record; passes an SPF validator with ≤10 lookups.
- `SYS-AUTH-002` (MUST) 2048-bit DKIM key generated in **our admin console**, **signing enabled**, signature verifies on a live test (header shows `dkim=pass`).
- `SYS-AUTH-003` (MUST) DMARC published; **staged plan** documented; end-state target is `p=reject` (or a justified `quarantine`).
- `SYS-AUTH-004` (MUST) A monitored mailbox receives and reviews `rua` reports (fed into CAP-DEL).
- `SYS-AUTH-005` (SHOULD) MTA-STS in `enforce` after a ≥2-week `testing` period; TLS-RPT active.
- `SYS-AUTH-006` (MAY) BIMI published once DMARC is at enforcement; VMC obtained if a checkmark is required.
- `SYS-AUTH-007` (MUST) **Our deliverability telemetry** onboarded; spam-complaint rate monitored **< 0.30% (target < 0.1%)** (CAP-DEL).

---

### 4.4 CAP-SMB — Shared / Team Mailbox (Native Platform Feature) (Layer L3) — **KEY DIFFERENTIATOR**

**Objective.** Deliver a **first-class shared/team mailbox** in our platform — a single team address (e.g., `support@`, `sales@`) that multiple people handle collaboratively with **clear ownership and no collisions or silent drops** — built natively, not assembled from primitives or bought as a bolt-on.

> **Reframing from the Google-tenant version.** Earlier this capability compared the ways to get a shared mailbox *on Google* (Collaborative Inbox, the native Shared inbox, delegation, distribution lists, or third-party tools like Hiver/Front). **We are building the platform, so the shared mailbox is ours to design as a first-class object.** The old "options" survive only as **design models** that inform what we implement. The decisive advantage of building our own: we can bake in **collision detection, assignment, internal notes, @mentions, auto-assignment, and SLA analytics natively** — exactly the capabilities Gmail/Workspace lacks and for which their users must buy third-party layers. **Our recommendation: implement the full-featured shared-mailbox object (Models C + E below) natively.**

**Design models (what to build, distilled from the prior options):**

#### 4.4.A Collaborative-inbox pattern (assign / resolve / shared labels)
- *Model*: a shared message list with **workflow state** — members **take** a conversation, **assign** it, mark **resolved / no-action / duplicate**, apply **shared labels**, filter by assignee/status.
- *Adopt*: **Yes** — this is the baseline workflow our shared mailbox MUST provide, but **inside our unified UI** (not a separate web app), which is where the Google version (Groups UI, no Gmail integration) fell short.

#### 4.4.B Delegation pattern (multi-user access + "sent by" attribution)
- *Model*: multiple users open one shared mailbox from their own account; each sent message shows the **shared address (from)** plus **which member sent it (sent by)**.
- *Adopt*: **Yes, as the access substrate** — our shared mailbox grants membership to N users with a **true shared Sent folder** and per-action attribution. (We are not bound by Google's ~40-concurrent/1,000-delegate limits; we set our own, sized per CAP-NFR.)

#### 4.4.C Dedicated shared-mailbox object (first-class)
- *Model*: the shared mailbox is a **distinct object** (not a hack on a personal account or a mailing list) with its own storage, folders, permissions, and membership — the Microsoft-style first-class shared mailbox that Google historically lacked.
- *Adopt*: **Yes — recommended core.** Build the shared mailbox as a first-class entity.

#### 4.4.D Distribution-list pattern (fan-out, no shared queue)
- *Model*: one address fans every message to each member's own inbox; **no shared queue or assignment**.
- *Adopt*: **Yes, but only for broadcast** (`team@`, `announce@`) — explicitly **not** the collaborative shared mailbox. Offer it as a separate, clearly-labeled construct.

#### 4.4.E Full collaboration layer (the differentiator — build natively)
- *Model*: **collision detection** ("Sam is replying"), **internal notes + @mentions**, **round-robin / rules-based auto-assignment**, and **SLA / response-time analytics** — what Gmail users buy Hiver/Front/Help Scout for.
- *Adopt*: **Yes — native.** Building this in is the platform's headline shared-mailbox advantage; it removes the duplicate-reply/missed-reply failure mode at its root. (Realized in the UI by Document 2 UI-COLLAB/UI-QUEUE.)

**Technology / mechanism.** A shared mailbox is a first-class mailbox object (Model C) with a **membership/ACL model** (Model B), a **workflow-state store** for assignment/resolution/labels (Model A), and a **realtime collaboration service** for presence/collision/notes/@mentions/auto-assignment plus an **analytics pipeline** for SLA/response-time (Model E). Send-as-the-team-address is enforced at our MTA (CAP-MTA) so replies always originate from the shared address.

**Technical dependencies.** CAP-MBX (mailbox/folders/compose primitives the shared mailbox reuses), CAP-MTA (send-as-team-address), CAP-ADM (directory for members/assignees/@mentions), CAP-WAM (admin creates/configures shared mailboxes, sets membership and auto-assignment/SLA), Document 2 (UI-QUEUE/UI-COLLAB).

**Stack.** Shared-mailbox object + membership/ACL · workflow-state store · realtime collaboration service (presence/collision/notes/mentions) · auto-assignment rules engine · SLA/analytics pipeline.

**How it all works together.** Admin creates a shared mailbox and adds members (CAP-WAM) → inbound mail lands in the shared queue (CAP-TRN/CAP-INB) → members see ownership/status and **real-time collision indicators**; they claim/assign, leave internal notes, @mention colleagues, and resolve → replies send **from the team address** with **sent-by attribution** → SLA/analytics track performance. **The result is the accountable, collision-free team handling that native Gmail cannot do — delivered natively.**

**Results (categorized).**
- *Functional/Differentiator*: First-class shared mailbox with assignment, notes, @mentions, **collision detection**, auto-assignment, and analytics — natively, no third-party layer.
- *Operational*: One unified UI (no context-switch to a separate web app); admin-configurable membership/rules/SLA.
- *Trust/Accountability*: Clear ownership + sent-by attribution; no duplicate/missed replies.
- *Cost*: No per-seat third-party tool — the capability ships in the product.

**Acceptance criteria.**
- `SYS-SMB-001` (MUST) The shared mailbox is a **first-class object** (Model C) with membership/ACL, its own folders, and a **true shared Sent folder**.
- `SYS-SMB-002` (MUST) **Collaborative workflow** (assign/claim/reassign, resolve/no-action/duplicate, shared labels) works inside the unified UI.
- `SYS-SMB-003` (MUST) Replies send **from the team address** with **sent-by attribution** — verified by an external test.
- `SYS-SMB-004` (MUST) **Collision detection** (presence / "is replying") prevents/warns duplicate replies; **internal notes + @mentions** and **auto-assignment** are present (Model E) — the differentiators, built natively.
- `SYS-SMB-005` (MUST) The "who handled this" trail and **SLA/response-time analytics** are demonstrable.
- `SYS-SMB-006` (SHOULD) A separate **distribution-list** construct (Model D) is available for broadcast addresses, clearly distinguished from collaborative shared mailboxes.

---

### 4.5 CAP-SEC — Security, Authentication & Access Controls (Layer L4)

**Objective.** Protect the platform, mailboxes, and data against takeover, unauthorized access, exfiltration, and interception — proportionate to data sensitivity (all controls are built-in).

**Features.** 2-Step Verification & passkeys; our context-aware access engine; our advanced-protection mode; OAuth/IMAP/POP/SMTP governance; spam/phishing/malware + our attachment sandbox; our DLP engine; encryption (TLS, at-rest, S/MIME, CSE); allow/block lists.

**Technology / mechanism.**
- **2SV / passkeys**: Admin enables (our admin console → Authentication → 2-Step Verification), then **enforces** by OU/group with deadline + grace. Methods strongest→weakest: **security keys/passkeys (FIDO2, phishing-resistant)** → our push-prompt → authenticator TOTP → SMS/voice (weakest, exclude when enforcing). The "Only security key" option now **accepts passkeys**. **We enforce 2SV for admin accounts by policy.**
- **our context-aware access engine (built-in)**: Zero-Trust gate granting/denying app access by **identity + device posture + IP + geography**. Deploy in **monitor** mode, then **active**. Device signals require **Endpoint Verification**; core services re-evaluate continuously, SAML apps at sign-in only.
- **our advanced-protection mode**: strongest protection for high-risk users; **requires security keys/passkeys**, blocks most third-party app access.
- **OAuth/IMAP/POP/SMTP**: Admin governs IMAP/POP (our admin console → client-access settings). **Our platform requires OAuth for client access — no password-only legacy access**; app passwords require 2SV. Restricted API scopes (e.g., `https://mail.google.com/`) are governed by our own API scope-approval process.
- **Spam/phishing/malware**: on by default; our **Safety** settings add spoofing/unauthenticated-sender protection. **our attachment sandbox** (built-in) detonates attachments in isolation.
- **our DLP engine (Enterprise Std/Plus, Frontline, Education)**: rules scan outbound/inbound bodies + attachments for sensitive patterns (PCI/PII/custom detectors) → **warn / quarantine / block** (block > quarantine > warn), or auto-classify. Limits: scans **first ~1 MB** of a file, **no** audio/video, **no** Docs comment threads.
- **Encryption**: **TLS in transit** (opportunistic by default; MTA-STS/TLS setting can require). **AES-256 at rest** by our platform. **S/MIME (built-in, hosted)** signs/encrypts via certificates. **Client-Side Encryption (CSE)** (built-in; configurable default-on per OU): encrypt/decrypt in the **user's browser** with keys from an external key service — **our platform cannot read content.** Viewing requires a supported browser; external recipients without our client can't open CSE/E2E content; our archival can retain CSE/E2E items but **cannot search their content**.
- **Allow/block lists**: per-OU IP/domain/address allowlists, blocked senders, approved senders.

**Technical dependencies.**
- CAP-FND (DLP / sandbox / CSE / context-aware access are built-in modules, enabled per policy).
- CAP-AUTH (Safety anti-spoofing leans on SPF/DKIM/DMARC results).
- Endpoint management (§4.7) for our context-aware access engine device signals.
- An external key-management service for CSE.

**Stack.**
- Admin console: Security, Authentication, our context-aware access engine, our mail service Safety/Compliance, DLP rules.
- FIDO2 security keys / passkeys.
- External KMS/IdP for CSE; certificate authority for S/MIME.

**How it works together.** A delegate authenticates → **2SV/passkey** proves identity → **our context-aware access engine** checks device/IP/geo → access granted to the shared mailbox → **OAuth** governs any API/client access → outbound mail passes **DLP** scanning → **TLS/MTA-STS** encrypts in transit → **at-rest/S-MIME/CSE** protects storage → **Safety** filters block spoofed inbound. Each control narrows the attack surface in sequence.

**Critical notes.**
- **OAuth-only since May 2025** broke legacy Outlook/Apple Mail password logins — plan migration.
- **CSE is the only option that removes our platform's ability to read content**; it costs UX (browser restriction, no external-recipient access without our client, unsearchable in our archival service). Use only where the data class demands it.
- Native DLP has real gaps (1 MB scan limit, no A/V, no Docs comments) — **not** a complete data-protection program.

**Results (categorized).**
- *Security*: Account-takeover risk cut sharply (2SV/passkeys); Zero-Trust conditional access; exfiltration controls (DLP); interception defeated (TLS/MTA-STS); provider-blind content where required (CSE).
- *Compliance*: Demonstrable access controls and encryption support audits/BAA.
- *Operational*: Centralized, OU-scoped enforcement.
- *Cost/UX trade-off*: Strongest controls (CSE/Sandbox/CAA) impose UX constraints.

**Acceptance criteria.**
- `SYS-SEC-001` (MUST) 2SV enforced for **all** users with access to the shared mailbox; admins on phishing-resistant methods (passkey/security key); SMS excluded from enforcement.
- `SYS-SEC-002` (MUST) Our **Safety** anti-spoofing settings enabled.
- `SYS-SEC-003` (MUST) IMAP/POP/SMTP access governed; legacy password access confirmed disabled (OAuth-only).
- `SYS-SEC-004` (SHOULD, MUST if sensitive data) DLP rules for the relevant data classes active and tested (warn/quarantine/block verified).
- `SYS-SEC-005` (SHOULD) our context-aware access engine deployed (monitor → active) for the shared-mailbox OU.
- `SYS-SEC-006` (Conditional MUST) CSE enabled where a no-provider-access requirement exists; otherwise documented as not required.
- `SYS-SEC-007` (MUST) TLS in transit verified; MTA-STS enforced per §4.3.

---

### 4.6 CAP-CMP — Compliance, Retention & eDiscovery (Layer L5)

**Objective.** Ensure mail is retained, preserved on legal hold, discoverable, and auditable to the organization's regulatory and legal obligations.

**Features.** our archival service (retention, holds, search, export); retention/deletion policy; audit logs & reporting; compliance footers/disclaimers.

**Technology / mechanism.**
- **Our archival service (built-in)**: governance for mail (and, if present, chat / files / meeting recordings). **Retention rules** (default + custom, by OU/service, finite or indefinite); **holds** (preserve indefinitely for litigation, override deletion, account/OU/group scoped, condition-limited for mail/chat); **search** (account/OU/date/keyword, Boolean, `type:`, `deliveredto:`); **export** (MBOX/PST with metadata + chain-of-custody hashes; available 15 days; 10 GB/ZIP).
- **Audit logs**: Our admin console Reporting → audit logs (mail log events, login, admin), exportable to an **analytics/log warehouse**; **our security-investigation tool** (Enterprise) for hunting/bulk remediation; **our alert center** for notifications.
- **Compliance footer**: a routing **"append footer"** content-compliance rule (org/OU-level).

**Technical dependencies.**
- CAP-FND with the **archival service enabled**. *Blocking for any retention requirement.*
- **complete-capture journaling** enabled so app-generated mail is discoverable.
- Custom admin roles with archival privileges (§4.7) for least-privilege access.

**Stack.**
- Our archival console.
- Our admin console Reporting + analytics/log-warehouse export.
- our mail service routing (footer rule).

**How it works together.** Retention rules define **how long** mail lives → holds **override** deletion for litigation → eDiscovery **searches and exports** with chain-of-custody → audit logs provide the **who/what/when** → footers append required disclaimers. **Without archival rules, nothing is retained beyond normal user/service purging — and deleting a user/license can irreversibly purge their data.**

**Critical notes.**
- **Our archival service is not a backup** — there is **no restore-to-account**; it preserves and exports, it does not recover.
- Deleting a user without a hold risks **irreversible** data loss.
- CSE content (§4.5) is retainable but **not searchable** in our archival service — a real eDiscovery limitation.

**Results (categorized).**
- *Compliance*: Defensible retention; litigation holds; eDiscovery export with chain-of-custody.
- *Operational*: Data survives employee departure (held even after account deletion).
- *Security/Audit*: Full audit trail; alerting on risk events.
- *Risk*: Misconfiguration (no rules / premature deletion) → irreversible loss — explicitly tracked in §8 (Risks).

**Acceptance criteria.**
- `SYS-CMP-001` (Conditional MUST — if any retention/legal obligation) Our archival service active.
- `SYS-CMP-002` (MUST, if archival enabled) Retention rules documented and applied per data class; **longest applicable rule** behavior understood.
- `SYS-CMP-003` (MUST, if archival enabled) complete-capture journaling enabled.
- `SYS-CMP-004` (MUST, if archival enabled) A tested hold + eDiscovery search + export dry-run completed.
- `SYS-CMP-005` (SHOULD) Audit logs exported to an analytics/log warehouse for long-term analysis.
- `SYS-CMP-006` (MAY) Compliance footer rule active where legally required.

---

### 4.7 CAP-ADM — Administration & Management

**Objective.** Provide scalable, least-privilege administration: provisioning, identity sync, delegated roles, endpoint management, and message-level observability.

**Features.** OUs & configuration groups; provisioning (manual/CSV/directory-sync/our directory API/SSO-SAML/SCIM); delegated admin roles; endpoint (mobile device) management; our log search & reporting.

**Technology / mechanism.**
- **OUs/config groups**: §4.1; groups override OU.
- **Provisioning**: manual, **bulk CSV**, **our directory-sync connector** (one-way sync from LDAP/AD), **our directory API**, or **SSO/SAML** with a third-party IdP (Okta, Entra ID); **SCIM** auto-provisioning with supported IdPs.
- **Delegated admin**: pre-built roles (User Management, Groups, Help Desk, Services) or **custom** roles with granular privileges (Mail Settings, Archival), scoped to OUs.
- **Endpoint management**: **Basic** (agentless screen-lock/wipe) or **Advanced** (app management, compliance rules, OS/encryption checks) — required to feed device signals to our context-aware access engine (§4.5).
- **Observability**: **our message-trace log search (MLS)** traces individual message delivery/status; Reports show per-user usage, 2SV enrollment, security status; message tracing in logs.

**Technical dependencies.**
- CAP-FND tenant + OUs.
- For directory-sync/SSO: an on-prem/cloud directory or IdP.
- For Advanced endpoint + CAA: appropriate tier.

**Stack.**
- Our admin console (Directory, Roles, Devices, Reporting).
- Our directory-sync connector / IdP (SAML/SCIM).
- Analytics/log warehouse (log export).

**How it works together.** Identity flows from the IdP/directory → users land in OUs → policy (mail/security) applies by OU/group → delegated admins operate within scoped roles → endpoint signals feed Zero-Trust access → MLS/reporting give per-message and per-user visibility. **This layer makes the system operable at scale and is where day-2 support lives.**

**Results (categorized).**
- *Operational*: Automated provisioning/deprovisioning; least-privilege admin; per-message tracing for support.
- *Security*: Device-posture enforcement; reduced standing privilege.
- *Compliance*: Auditable admin actions; reporting.

**Acceptance criteria.**
- `SYS-ADM-001` (SHOULD, MUST at scale) Provisioning method chosen (CSV for small, directory-sync/SCIM for scale) and documented.
- `SYS-ADM-002` (MUST) Delegated admin roles defined with least privilege; no unnecessary super-admins.
- `SYS-ADM-003` (SHOULD) Endpoint management enabled for devices accessing the shared mailbox.
- `SYS-ADM-004` (MUST) MLS/message tracing verified usable for a support scenario.
- `SYS-ADM-005` (SHOULD) Audit logs exported for retention/analysis.

---

### 4.8 CAP-INT — Migration & Integration

**Objective.** Migrate existing mail into our platform and enable programmatic and inter-system integration (relay, API, CRM/helpdesk, collaboration suite) without breaking authentication.

**Features.** Data migration (our import tools/our bulk-migration tool); our mailbox API; SMTP relay vs restricted our mail service SMTP; collaboration-suite integration (Calendar/Chat/Meet/Drive); third-party CRM/helpdesk/marketing patterns.

**Technology / mechanism.**
- **Data migration TO our platform**:
  - **Our mail-import service** (Admin console): from **Exchange Online / Microsoft 365** via OAuth/domain-wide delegation, or **IMAP** providers (Yahoo, iCloud, GoDaddy, Zoho, Titan) — up to **100 IMAP users/batch**, needs each user's IMAP password/ASP, one-to-one or many-to-one mapping.
  - **Our Exchange-migration tool** (our Exchange-migration tool): email+calendar+contacts from Exchange 2007–2019/Online, or email-only from any RFC 3501 IMAP server (Notes, GroupWise); uploads via our mailbox API.
  - **our bulk-migration tool** (Business Plus+): large-scale.
- **our mailbox API**: read/send/modify/labels/delegate management; OAuth scopes graded basic→sensitive→restricted; service-account + domain-wide delegation for server-to-server, gated by our own multi-party approval for high-privilege scopes.
- **Sending channels (apps/printers/devices)**:
  - **SMTP relay** (`relay.<our-platform>`, ports 25/465/587): admin route; **up to 10,000 recipients/day per user**; 100 recipients/transaction; can send externally; auth by IP or SMTP AUTH; applies our security/filtering; new accounts throttled ~100/day for the first month.
  - **`submit.<our-platform>`** (465/587): per-user auth with an **app password**; 2,000 messages/day; sends anywhere.
  - **`intake.<our-platform>`** (25, no auth, IP-verified): sends to your org's users **only**.
  - Our relay and per-user submission limits count **separately**.
- **Collaboration suite**: Our mail integrates with Calendar (invites/scheduling), Chat/Spaces, Meet (one-click video), Drive (attachment-to-link); Groups share Drive/Calendar.
- **Third-party CRM/helpdesk/marketing**: via our mailbox API/OAuth (HubSpot, Salesforce, Zendesk), Apps Script, or shared-inbox layers (§4.4.E). Each external sender MUST be added to **SPF includes + DKIM** to preserve DMARC alignment.

**Technical dependencies.**
- CAP-AUTH (any integrated sender must be authentication-aligned or it fails DMARC).
- Source-system credentials/permissions for migration.
- OAuth client + scope approval for API integrations.

**Stack.**
- Our admin console mail-import; Exchange-migration tool; bulk-migration tool.
- our mailbox API + OAuth/service accounts.
- SMTP relay route config.
- Third-party connectors.

**How it works together.** Existing mail is migrated in (our import tools) → users continue in our platform → apps/CRMs send **as the domain** via API or relay, **with SPF/DKIM aligned** so DMARC passes → collaboration tools enrich the mailbox. **The cardinal rule: every new sending source must be folded into the authentication stack, or it will be quarantined/rejected.**

**Critical notes.**
- Misconfigured **SMTP relay** has been abused to send malicious mail — **lock down allowed IPs**.
- IMAP migrations move **email only** (no calendar/contacts).
- Adding a CRM/marketing sender without updating SPF/DKIM is the most common post-launch deliverability regression.

**Results (categorized).**
- *Functional*: Historical mail preserved; programmatic send/receive; CRM/helpdesk integration.
- *Deliverability*: Maintained **only if** each sender is authentication-aligned.
- *Operational*: Apps/devices send within governed, observable channels.
- *Security*: Relay locked to known IPs; API access OAuth-scoped.

**Acceptance criteria.**
- `SYS-INT-001` (Conditional MUST) Migration method selected and a pilot batch migrated/verified before cutover.
- `SYS-INT-002` (MUST) Every integrated sending source added to SPF includes and (where applicable) DKIM; DMARC alignment re-verified after each addition.
- `SYS-INT-003` (MUST, if relay used) SMTP relay restricted to known IPs/authenticated senders; abuse-hardening confirmed.
- `SYS-INT-004` (SHOULD) API integrations use least-privilege OAuth scopes; restricted scopes governed by our scope-approval process.

---

### 4.9 CAP-DEL — Outbound Deliverability & Reputation Management (Layer L2+) — **CRITICAL, NEW**

> **Why this is its own capability.** CAP-AUTH (§4.3) makes mail *authenticated*. Authentication is necessary but **not sufficient** to land in the inbox. Independent industry data consistently shows **roughly one in six emails never reaches the inbox** (inbox-placement averages ~83–84%). Deliverability is governed by **three pillars working together — infrastructure/authentication, content, and reputation** — plus list and engagement quality. This capability specifies the system that keeps external mail *out of spam* on an ongoing basis. It is operational and continuous, not a one-time DNS task.

**Objective.** Ensure mail our platform sends to **external** recipients is consistently placed in the **inbox, not spam or rejected**, by establishing reputation, monitoring it continuously (with telemetry **we** own), and enforcing sending hygiene — and by meeting the bulk-sender mandates external receivers (Gmail/Yahoo/Microsoft) now enforce.

**Features.**
- Sender-reputation establishment and monitoring (domain + IP).
- **Our deliverability telemetry** (built on DMARC aggregate reports + our MTA send/deferral/bounce/complaint logs): compliance checks, spam-complaint rate, authentication pass-rate, encryption coverage, delivery errors, feedback-loop processing. *Optional external provider signals* (Gmail Postmaster Tools, Microsoft SNDS, Yahoo FBL) are used **if available, never depended on**.
- Spam-complaint-rate monitoring against policy thresholds.
- Feedback-loop (FBL) processing and per-stream `Feedback-ID` tagging.
- List hygiene: bounce handling, suppression lists, spam-trap avoidance, engagement-based pruning.
- Sending-pattern controls: volume consistency, **domain/IP warming**, throttling, stream separation (transactional vs bulk).
- Blocklist/DNSBL monitoring and remediation.
- Content/format hygiene (one-click unsubscribe for promotional mail, valid From, no spammy patterns, mobile-rendered).
- Abuse mailbox (`abuse@`/`postmaster@`) monitoring.

**Technology / mechanism.**
- **Sender reputation** is the receiver's trust rating of your sending **domain and IP**, built from sending behavior (volume consistency, complaint rate, bounce/spam-trap hits, authentication health, engagement). Receivers weight this like a credit score; high reputation → inbox, low → spam/reject.
- **Our deliverability telemetry** is built from signals **we own**: **DMARC aggregate reports** (universal, provider-independent) + **our MTA logs** (sends, deferrals, bounces, complaints) + **blocklist checks**. This is the dependency-free core. **External provider dashboards** — Gmail's **Postmaster Tools**, Microsoft **SNDS**, Yahoo **FBL** — are *optional supplementary* signals about how one specific provider views our sending: useful, but provider-specific, lagged (~24–48 h), and not required. *(Context: Gmail retired its reputation-score dashboards in 2025, leaving a compliance/spam-rate view — a reminder that external dashboards change and must never be a hard dependency.)*
- **External enforcement (critical interop reality):** major receivers now **reject** non-compliant mail at the SMTP level — Gmail (since Nov 2025), Microsoft (`550 5.7.515`), Yahoo aligned. A compliance failure is no longer "goes to spam" but "mail is rejected." Our platform must produce compliant mail **by default** so it is accepted.
- **Spam-complaint thresholds (`[VERIFY]`):** keep the user-reported spam rate **below 0.10%** (recommended); **0.30% is a policy violation** with material inbox-placement damage. Use the **`Feedback-ID`** header to attribute complaints to specific streams/campaigns.
- **Feedback loops (FBL):** we process complaint feedback from providers' feedback-loop programs (Gmail, Yahoo, Microsoft SNDS — some via **M3AAWG**) and from **DMARC/ARF** reports; complaint data drives our suppression store.
- **Warming:** new sending domains/IPs must ramp volume **gradually** (start with the most engaged recipients, increase over days/weeks) so receivers build trust; a cold spike (e.g., 1k → 15k in a week) reads as spam.
- **List hygiene:** remove hard bounces, suppress complainers/unsubscribes, avoid **spam traps** (recycled/pristine addresses used to catch poor list acquisition), and prune chronically unengaged recipients — unengaged sending is the leading cause of reputation decline.
- **Blocklists/DNSBLs:** public IP/domain blocklists; a listing damages deliverability and requires a delisting request plus root-cause fix.
- **Bulk-sender mandate (Gmail/Yahoo, enforced):** SPF **and** DKIM, DMARC at least `p=none`, **one-click unsubscribe (RFC 8058)** for promotional mail, TLS, and spam rate < 0.30% for senders of >5,000 msgs/day to Gmail.

**Technical dependencies.**
- CAP-AUTH complete (SPF, DKIM, DMARC, TLS, MTA-STS) — the substrate our telemetry reports on.
- CAP-INT: every sending source (CRM, relay, marketing) must be authentication-aligned (or it drags reputation and fails the mandate).
- A monitored DMARC `rua` mailbox (CAP-AUTH) for cross-checking who sends as the domain.
- Our bounce/complaint processing path feeding suppression.

**Stack.**
- **Our deliverability telemetry** (DMARC ingestion + MTA-log analytics + blocklist checks). *Optional:* external provider dashboards (Gmail Postmaster Tools, Microsoft SNDS, Yahoo FBL).
- DMARC aggregate-report analytics (CAP-AUTH).
- Blocklist/DNSBL monitoring (e.g., MXToolbox-class checks).
- Our suppression/bounce store.
- For high-volume: dedicated IP(s) (generally justified above ~1,000/day or ~30,000/month) vs shared pool.

**How it works together (the result chain).**
```
Authenticated mail (CAP-AUTH)
   → consistent volume + warming        → reputation builds
   → engaged recipients open/reply       → positive engagement signal
   → low complaints (FBL/suppression)    → spam rate stays < 0.1%
   → our telemetry compliance = all pass  → no SMTP rejection
   → blocklist-clean, clean list          → inbox placement
   ⇒ RESULT: external mail lands in inbox, not spam, and is not rejected
A failure in any link (cold spike, dirty list, high complaints, auth gap)
   → reputation drop → spam placement → (now) 5xx rejection
```

**Critical notes / gotchas.**
- **Reputation is not a single visible score** — diagnose by combining our telemetry (DMARC + MTA logs + blocklist) and correlating to sending streams; external provider dashboards add per-provider colour but are not the source of truth.
- **Provider dashboards are provider-specific** — Gmail's covers Gmail only, Outlook needs Microsoft SNDS, Yahoo its own FBL; rely on our own DMARC + MTA telemetry as the universal layer and don't assume one provider's health = universal placement.
- For a **small internal team mailbox** that sends low external volume, formal reputation tooling may be light-touch — but the **authentication mandate still applies**, and any move into outbound campaigns (sales/marketing) immediately makes this capability load-bearing.
- **Admin over-whitelisting and inbound gateways** (see CAP-INB) can mask problems and even get spam delivered — **our alert center MUST flag risky-allowlist conditions**.
- Authentication health ≠ engagement; you can pass every technical check and still land in spam from poor list/engagement quality.

**Results (categorized).**
- *Deliverability*: External mail reaches the inbox; bulk-sender compliance avoids SMTP rejection.
- *Reputation*: Domain/IP reputation maintained and recoverable (per CAP-REP); warming prevents cold-start spam.
- *Operational/Observability*: Continuous DMARC + MTA-log + blocklist visibility (plus optional provider dashboards); complaints attributed by stream via `Feedback-ID`.
- *Compliance*: Meets external receivers' enforced sender requirements; one-click unsubscribe where promotional.
- *Cost*: Avoids deliverability-loss costs (missed customer mail); dedicated-IP cost only when volume justifies.

**Acceptance criteria.**
- `SYS-DEL-001` (MUST) **Our deliverability telemetry** operational (DMARC ingestion + MTA-log analytics + blocklist); compliance, spam-rate, authentication, and delivery-error views reviewed on a defined cadence (weekly minimum); external provider dashboards enrolled where the org sends to those providers.
- `SYS-DEL-002` (MUST) **Compliance checks pass** in our telemetry; any Fail (in our checks or an external provider dashboard) is treated as a release/operations blocker (risk of SMTP rejection).
- `SYS-DEL-003` (MUST) User-reported spam rate monitored and held **< 0.30% (target < 0.10%)**; `Feedback-ID` set per stream.
- `SYS-DEL-004` (MUST) Bounce/complaint suppression process exists; hard bounces and complainers are suppressed automatically.
- `SYS-DEL-005` (SHOULD) Domain/IP **warming plan** documented and followed before any volume sending; stream separation (transactional vs bulk) in place.
- `SYS-DEL-006` (SHOULD) Blocklist/DNSBL monitoring active with a delisting runbook.
- `SYS-DEL-007` (MUST, if promotional mail) One-click unsubscribe (RFC 8058) implemented and honored within the required window.
- `SYS-DEL-008` (SHOULD) Abuse/postmaster mailbox monitored.

---

### 4.10 CAP-INB — Inbound Validation, Filtering, Quarantine & Threat Detection (Layer L1–L5) — **CRITICAL, NEW**

> **Critical build approach (we are the platform now).** Since we build the platform, **we build the inbound filtering engine** — but **do not reinvent spam ML from scratch.** Mature open-source engines already reach the bar (industry leaders block **>99.9%** of spam/phishing/malware and scan hundreds of billions of attachments weekly); **build on proven components** — e.g., an **Rspamd/SpamAssassin-class** content+reputation engine, **ClamAV-class** AV, plus DNSBL and authentication checks — and add the four things that make an *enterprise* inbound system: **(1)** capture & store the **validation verdict** (SPF/DKIM/DMARC + spam/phish signals) for every message; **(2)** **quarantine + human review** workflows; **(3)** **audit/retention/eDiscovery** of inbound (incl. spam); **(4)** **behavioral/BEC** detection on top of authentication. The engineering goal is *integration and operation of best-in-class components*, not inventing a worse classifier.

**Objective.** Validate every inbound message's authenticity, **save/retain** it (including spam) per policy, **identify and handle** spam/phishing/malware (warn, spam-folder, or quarantine for review), and provide the audit trail to prove what happened — without degrading legitimate delivery.

**Features.**
- Inbound authentication **verification** (SPF/DKIM/DMARC/ARC checks on receipt) and capture of results.
- **Our spam/phishing/malware filtering engine** (built on proven components) + our **Safety** controls.
- **Our pre-delivery scanning** and **our attachment sandbox** (detonation).
- **Spoofing & authentication** protection (domain/employee-name spoof, unauthenticated senders, lookalike).
- **Our quarantine** (moderation tool) for inbound (and outbound) review.
- **Content compliance** and **objectionable-content** rules (criteria-based block/quarantine/modify).
- Allowlist/blocklist/approved-senders and **restrict-delivery**.
- Inbound **storage/retention** of all mail incl. spam (our archival + complete-capture journaling, §4.6).
- **Threat detection**: behavioral/BEC analysis (our signals + optional specialist engine), and optional external threat-intel lookups (e.g., a VirusTotal-class service) via our investigation tool.
- Validation **logging** to a searchable store (our log search / audit logs / analytics warehouse).

**Technology / mechanism.**
- **How modern spam detection works (so the design is informed):** mailbox providers run a **layered pipeline** — (a) **connection/reputation** checks (sender IP/domain reputation, DNSBLs), (b) **authentication** (SPF/DKIM/DMARC/ARC), (c) **content analysis** historically via **Bayesian/Naïve-Bayes** probability (Paul Graham's "A Plan for Spam" lineage; ~99.9%+ accuracy at scale) now augmented by **deep-learning** models that understand context, and (d) **behavioral analysis** that detects **Business Email Compromise (BEC)** by modeling relationships and spotting anomalous tone/requests from compromised-but-authenticated accounts (early-2025 behavioral engines reported ~6× better invoicing-fraud detection). Attackers increasingly use **AI-generated** phishing (one analysis found ~82.6% of phishing mail Sept 2024–Feb 2025 contained AI), which is exactly why static authentication alone is insufficient and behavioral/ML layers matter. **Implication:** authentication catches spoofing; ML/Bayesian catches content spam; **behavioral** catches account-takeover/BEC — a complete inbound posture needs all three, and **we must implement all three** (reusing proven engines for the ML/Bayesian layer).
- **Inbound authentication verification:** our receiving MTA evaluates SPF/DKIM/DMARC/ARC on receipt; our **Safety → spoofing & authentication** settings choose actions (warning banner / move to spam / quarantine) for unauthenticated or spoof-like mail; **restrict-delivery** can accept mail **only** from listed, DKIM/SPF-authenticated domains.
- **Our pre-delivery scanning:** runs improved suspicious-content detection **before** delivery (adds some latency); admin-configurable per OU.
- **Our attachment sandbox (built-in):** virtually executes attachments in isolation before delivery; configurable max delay (≈ minutes); threats → spam or quarantine; runs independently of compliance scans.
- **Our quarantine (moderation tool):** admin-defined rules send matching inbound/outbound messages to a **quarantine** where reviewers **release** or **deny** before delivery; messages held for a **configurable window** then deleted (our archival preserves beyond that — *we set the window, it is not a fixed 30 days*); multiple named quarantines supported; searchable with our operators.
- **Content compliance / objectionable content:** rule engine matching sender/recipient/headers/body/word-lists to **block, quarantine, or modify**; quarantined objectionable mail goes to a designated admin for approve/deny (auto-deleted after 30 days).
- **Inbound gateway (caution):** if inbound is routed through a configured trusted-gateway IP, **our MTA skips authentication checks for that IP**, so misuse can silently break authentication for all inbound mail; test before org-wide rollout.
- **Investigation/forensics:** our **security-investigation tool** can search mail log events/messages, **view content with justification logged**, **bulk-delete malicious mail**, mark spam/phishing, and pull optional external threat-intel (VirusTotal-class) on attachments.

**Technical dependencies.**
- CAP-TRN (mail must be flowing inbound).
- CAP-AUTH (authentication results are the validation substrate).
- CAP-SEC: sandbox / advanced phishing & malware / investigation tool are **built-in modules** (no tier gate).
- CAP-CMP: **our archival + complete-capture journaling** for retaining inbound (incl. spam) beyond the quarantine window.
- Admin roles (CAP-ADM/CAP-WAM) scoped for quarantine and investigation access.

**Stack.**
- Our admin console → **inbound security** (pre-delivery scanning, attachment sandbox, advanced protection, allow/block, gateway), **Safety**, **Compliance** (content/objectionable/quarantine rules), **Routing**.
- **Our quarantine-management console**.
- **Our security center** (dashboard + investigation tool) + **log search** + audit logs → analytics warehouse.
- Our archival service (inbound retention/holds).
- *(Optional)* a specialist **anti-BEC / behavioral-phishing** engine integrated via our API — evaluated, not assumed.

**How it works together.**
```
Inbound message arrives (MX, CAP-TRN)
  → authentication verified (SPF/DKIM/DMARC/ARC) — result captured
  → reputation/connection + content ML (Bayesian/deep-learning) classify
  → our pre-delivery scan + attachment sandbox (attachments)
  → behavioral/BEC + spoofing checks
  → DISPOSITION:
        clean      → deliver to inbox
        suspicious → warning banner OR move to Spam
        risky/policy→ QUARANTINE (held for human release/deny, 30 days)
        malicious  → block / spam, bulk-removable via investigation tool
  → ALL inbound (incl. spam/quarantined) retained per our archival policy
  → every verdict logged (our log search / audit / warehouse) for audit & eDiscovery
  ⇒ RESULT: inbound is validated, saved, and spam is identified & handled,
            with a provable trail
```

**Critical notes / gotchas.**
- **Don't reinvent spam ML from scratch.** Build the engine on proven components (Rspamd/SpamAssassin/ClamAV-class); spend custom effort on **business rules, quarantine workflow, validation logging, and BEC/behavioral detection**, not on a from-scratch classifier that will underperform mature ones.
- **Admins routinely break filtering** via over-broad allowlists and inbound gateways; **our alert center MUST include a "risky-allowlist" alert**. Treat allowlisting as high-risk and minimal.
- **Quarantine is not retention** — quarantined mail is deleted at the end of its (configurable) window; only **our archival** preserves it longer. If inbound (incl. spam) must be retained for compliance, enable our archival + complete-capture journaling.
- **A trusted-gateway IP disables our auth checks for that IP** — a frequent silent-failure source.
- **Sandbox/pre-delivery scanning add latency** — roll out by OU and monitor.
- **Storing spam** has a privacy/retention trade-off — define what is retained and for how long, and who may view quarantined content (viewing requires logged justification in the investigation tool).
- A **custom or ICES layer** becomes a **data processor** with broad inbound access — assess per CAP-SEC trust-boundary rules before adopting.

**Results (categorized).**
- *Security*: high threat-block rate (targeting the ~99.9% bar set by major providers, on proven engines), augmented by sandboxing, spoof/BEC detection, and quarantine review.
- *Validation/Integrity*: Every inbound message's authentication verdict captured; spoofed/unauthenticated mail handled by policy.
- *Compliance/Retention*: All inbound (incl. spam) retained and discoverable via our archival; full audit trail of dispositions.
- *Operational*: Human-in-the-loop quarantine review; bulk malicious-mail remediation; per-message tracing (our log search).
- *Risk control*: Minimal-allowlist posture; latency and processor risks explicitly managed.

**Acceptance criteria.**
- `SYS-INB-001` (MUST) Inbound SPF/DKIM/DMARC/ARC **verification is active** in our MTA, and our **Safety** spoofing/authentication actions are configured (banner/spam/quarantine) for unauthenticated/spoof-like mail.
- `SYS-INB-002` (MUST) Our spam/phishing/malware engine is **on and not undermined** by allowlists; allowlist/gateway use is minimized, documented, and risk-reviewed; our **risky-allowlist alert** is enabled.
- `SYS-INB-003` (SHOULD; MUST if sensitive data) **Our pre-delivery scanning** and **attachment sandbox** enabled (rolled out by OU with latency monitoring).
- `SYS-INB-004` (MUST) At least one **inbound quarantine** is configured for risky/policy-matching mail with a defined **review (release/deny) workflow** and named reviewers.
- `SYS-INB-005` (MUST) **Inbound retention** decided: if inbound (incl. spam/quarantine) must be kept beyond the quarantine window, **our archival + complete-capture journaling** is enabled (ties SYS-CMP-003).
- `SYS-INB-006` (MUST) Every inbound disposition is **logged and searchable** (our log search/audit/warehouse); message tracing verified.
- `SYS-INB-007` (SHOULD) **Content-compliance / objectionable-content** rules defined for business-specific inbound handling (e.g., VIP-only delivery, sensitive-data routing).
- `SYS-INB-008` (CONDITIONAL) If a specialist anti-BEC engine is integrated, it is documented as a data processor, scoped, and security-assessed; otherwise the decision to rely on our built-in engine is recorded with rationale.
- `SYS-INB-009` (SHOULD) **Our security-investigation tool** access is configured for triage/bulk-remediation, with content-view justification logging enforced.

---

### 4.11 CAP-WAM — Admin Module (Administration Control Plane) — **NEW**

> **Scope of "admin module."** The user asked for a module "to manage everything as an admin," with the **sections and features** to adopt. **Our admin console** *is* the control plane; this capability defines the **adopted sections, what each manages, and the features to enable** — all features are **built-in** (no tier to purchase) — so the org has a deliberate admin operating model rather than an ad-hoc one. The shared-mailbox app's settings (§4.4/Doc 2) surface as an **app-admin section** within the same console; that app-admin UI is specified in Document 2 (UI-SET/UI-ADM).

**Objective.** Provide a complete, least-privilege administrative control plane covering identity, mail policy, security, deliverability, inbound/quarantine, compliance, monitoring, and support — organized into clear sections with the right features enabled and the right roles scoped.

**Features — the adopted admin sections (each a sub-module):**

| # | Admin section (module) | What it manages | Key features to adopt | Availability |
|---|---|---|---|---|
| WAM-1 | **Directory & Users** | Mailboxes, aliases, groups, OUs | User CRUD, bulk/CSV, **directory-sync/SCIM/SSO-SAML**, aliases, groups, OU tree, configuration groups | Built-in |
| WAM-2 | **Domains** | Domain identity & DNS posture | Our domain verification, secondary/alias domains, MX/SPF/DKIM/DMARC status surfacing | Built-in |
| WAM-3 | **Roles & Admin (IAM)** | Who can administer what | Pre-built + **custom delegated roles** (Mail Settings, Help Desk, Groups, **Archival**, **Security Center**, **Services**), OU-scoped privileges, least-privilege, super-admin minimization + break-glass | Built-in |
| WAM-4 | **Mail Policy** | Mail behavior & routing | Routing (split/dual/catch-all/footer), client access (IMAP/POP/SMTP/OAuth), send-as/delegation, compliance & objectionable-content rules | Built-in |
| WAM-5 | **Deliverability** (CAP-DEL) | Outbound inbox placement | **Our deliverability telemetry** review cadence (DMARC + MTA logs; optional external provider dashboards), blocklist checks, spam-rate watch, warming/stream policy | Built-in |
| WAM-6 | **Inbound Security & Quarantine** (CAP-INB) | Inbound validation & threats | Spam/Phishing/Malware controls, **Safety** (spoofing/links/attachments), **enhanced pre-delivery scan**, **attachment sandbox**, **quarantine (moderation tool)** review, allow/block, restrict-delivery | Built-in |
| WAM-7 | **Security Center** | Posture, threat hunting, response | **Security dashboard**, **Security health page** (recommended-settings checkup), **Investigation tool** (search, view-with-justification, **bulk-delete malicious mail**, mark spam/phishing, optional external threat-intel), **activity rules** | Built-in |
| WAM-8 | **Authentication & Access** | Sign-in security | **2SV/passkey** enforcement, **context-aware access**, advanced-protection mode, session controls, OAuth app governance/allowlisting | Built-in |
| WAM-9 | **Compliance & Archival** (CAP-CMP) | Retention, holds, eDiscovery | Archival retention/holds/search/export, complete-capture journaling, compliance footers, data regions | Built-in |
| WAM-10 | **Data Protection (DLP)** | Sensitive-data control | Our DLP rules (warn/quarantine/block), detectors, DLP incident dashboard | Built-in |
| WAM-11 | **Devices / Endpoint** | Device access posture | Basic/Advanced endpoint management, compliance rules feeding context-aware access, screen-lock/wipe | Built-in |
| WAM-12 | **Reporting & Monitoring** | Visibility & audit | **Reporting** (Highlights, Apps, User: Accounts/Apps-usage/**Security**), **Audit & Investigation** logs, **log search**, **admin email alerts**, **alert center**, **analytics-warehouse export** | Built-in |
| WAM-13 | **Apps & Integrations** | Connected apps, API, relay | Our API controls/OAuth scopes, app allowlisting, **SMTP relay/submission** config + IP lockdown, third-party connectors | Built-in |
| WAM-14 | **Licensing & Activation** | Perpetual-license validity & limits | License key/activation (incl. **offline activation** for air-gapped on-prem), seat/mailbox limit enforcement per license, edition/feature entitlement, version/update entitlement — **no recurring billing** | Built-in |
| WAM-15 | **App-Admin (custom, build path only)** | Shared-mailbox app settings | Members/access, shared labels, **auto-assignment/round-robin**, **business hours/SLA**, signatures, app audit — surfaced in Doc 2 (UI-SET) | Native |

**Technology / mechanism.**
- Our admin console applies settings hierarchically by **OU**, with **configuration groups overriding OU** for targeted exceptions.
- **Our security center** = **Dashboard** (panels incl. authentication report, a **custom-settings report** that flags where admin mail config *disagrees* with our spam filter, DLP incidents, file exposure; near-real-time refresh, configurable retention) + **Security health** (recommended-settings posture review) + **Investigation tool** (cross-service search, **justified content view**, bulk remediation, activity rules).
- **Reporting** = Highlights/Apps/User reports + **Audit & investigation** log events (mail, login, admin, files, devices), with **reporting/activity rules** that trigger email/alert-center notifications.
- **Our log search** traces a message's path (accepted/delivered/quarantined/bounced) — the most-used day-2 support tool.

**Technical dependencies.**
- CAP-FND + OUs (all admin features are **built-in** modules, enabled per policy).
- CAP-ADM provisioning + roles (this capability is the organized superset/operating model over CAP-ADM).
- Each managed sub-domain depends on its underlying capability (WAM-5↔CAP-DEL, WAM-6↔CAP-INB, WAM-9↔CAP-CMP, etc.).

**Stack.** Our admin console (all sections above) · security center · archival service · deliverability telemetry · analytics warehouse (log export) · the app-admin UI (Doc 2).

**How it works together.** Identity flows in (WAM-1) under least-privilege roles (WAM-3); mail policy, deliverability, and inbound security (WAM-4/5/6) govern flow; authentication/access and DLP (WAM-8/10) secure it; compliance/archival (WAM-9) retains it; reporting/security-center (WAM-7/12) provide continuous visibility, alerting, and forensic response; apps/relay (WAM-13) extend it safely. **One console, OU-scoped, role-gated — the single pane an admin uses to run the whole mailbox.**

**Results (categorized).**
- *Operational*: One organized control plane; faster onboarding/offboarding; day-2 support via our log search.
- *Security*: Least-privilege admin; posture checkups (Security health); threat hunting + bulk remediation; alerting.
- *Compliance*: Auditable admin actions; retention and eDiscovery in-module.
- *Governance*: Clear ownership of each section; deliberate feature adoption instead of defaults.

**Acceptance criteria.**
- `SYS-WAM-001` (MUST) A documented **admin operating model** listing each adopted section (WAM-1…), its owner, and the features enabled, mapped to tier.
- `SYS-WAM-002` (MUST) **Least-privilege roles** defined per section (e.g., Help Desk ≠ Archival ≠ Security Center); super-admins minimized; break-glass account secured.
- `SYS-WAM-003` (MUST) **Our security center** (dashboard + health + investigation tool) enabled and assigned; **activity rules** configured for key events.
- `SYS-WAM-004` (MUST) **Reporting + alert center + admin email alerts** configured; critical alerts (risky-allowlist phishing, spoofing, suspicious admin actions) routed to owners; logs exported to the analytics warehouse.
- `SYS-WAM-005` (MUST) **Our log search** verified usable for message tracing.
- `SYS-WAM-006` (SHOULD) **Security health** recommended-settings review completed and exceptions logged.
- `SYS-WAM-007` (CONDITIONAL, build path) The **custom app-admin module** (Doc 2 UI-SET/UI-ADM) covers members, shared labels, auto-assignment, SLA/business-hours, and app audit, role-gated.

---

### 4.12 CAP-MTA — Mail Transport Infrastructure (Our Mail Servers) (Layer L1) — **NEW, FOUNDATIONAL**

> **What this replaces.** In the old (Google-hosted) design, "the servers" were Google's — MX pointed at `smtp.google.com` and Google did all sending/receiving/queuing/TLS. In the standalone platform, **we build and operate the Mail Transfer Agents (MTAs) ourselves.** This capability is the physical substrate beneath CAP-TRN (routing) and the precondition for CAP-REP (reputation lives on *our* IPs).

**Objective.** Own the outbound and inbound mail-transport layer end-to-end: accept submissions from our users/apps, queue and deliver them to remote receivers over TLS, receive mail from the internet on our own MX, and handle bounces/DSNs — reliably, securely, and with the infrastructure hygiene that deliverability demands.

**Features.**
- **Outbound delivery MTA**: queue, retry/backoff, remote-MX lookup, TLS delivery, multi-IP egress, per-destination throttling.
- **Inbound receiving MTA**: our MX endpoint, connection/greylisting controls, hand-off to inbound validation/filtering (CAP-INB).
- **Submission service**: authenticated SMTP submission (587/465) + API submission for our users/apps.
- **DKIM signing** at egress; TLS (opportunistic + **MTA-STS** enforcement, ties CAP-AUTH).
- **Queue & DSN/bounce processing** feeding suppression (CAP-DEL).
- **IP & rDNS management**: dedicated egress IPs with valid **PTR / forward-confirmed reverse DNS (FCrDNS)**.
- **Egress IP pooling / stream separation** (transactional vs bulk vs per-tenant).

**Technology / mechanism.**
- Core protocol is **SMTP (RFC 5321)**. Reference implementations that prove the mechanics include **Postfix, Exim, OpenSMTPD, and Stalwart** (and turnkey stacks like Mailcow/Mail-in-a-Box) — we either operate a hardened build of one or implement equivalent behavior; **the point is we run it, not a third party.**
- **Outbound flow:** user/app authenticates to submission → message queued → **DKIM-signed** → recipient domain's **MX resolved** → delivery attempted over **TLS** (enforced where MTA-STS/DANE present) → success, deferral (retry with backoff), or bounce (**DSN** generated → suppression).
- **Inbound flow:** remote sender connects to **our MX (A/AAAA with valid PTR)** → optional greylisting/rate controls → message accepted → **authentication verified** and **spam/malware filtered** (CAP-INB) → delivered to mailbox storage.
- **rDNS/FCrDNS is mandatory:** our sending IP must have a PTR resolving to our mail hostname, and that hostname must resolve back to the same IP. **Missing/incorrect PTR is one of the top reasons mail is rejected, especially by Gmail.**
- **IPv4 still required:** many receivers don't reliably accept IPv6-only senders; provide dual-stack with IPv4 as primary.
- **Certificates:** TLS via ACME/Let's-Encrypt-class automation or our own CA.

**Technical dependencies.**
- CAP-FND (verified domains) and our DNS records (MX, A/AAAA, **PTR**).
- **Clean IP allocation** (CAP-REP) — IPs not already on policy blocklists (e.g., Spamhaus PBL covers ranges that "shouldn't send directly").
- TLS certificates; CAP-AUTH (DKIM keys, MTA-STS policy).
- 24/7 operations capability (queues, abuse, patching).

**Stack.** Outbound + inbound MTA cluster · queue store · submission service · DKIM signer · bounce/DSN processor · dedicated egress IPs with PTR/FCrDNS · TLS cert automation · per-tenant/stream IP pools.

**How it works together.** CAP-FND activates a domain → DKIM keys + MTA-STS published (CAP-AUTH) → our MTA signs and delivers outbound over TLS, defending reputation per CAP-REP → our MX receives inbound, which CAP-INB validates/filters/stores → bounces feed CAP-DEL suppression. **This is the engine; CAP-AUTH proves identity on it, CAP-REP earns trust for it, CAP-INB guards what comes into it.**

**Critical notes / gotchas.**
- **This is a 24/7 operational commitment**, not a deploy-and-forget service — queues back up, IPs get listed, certs expire, abuse happens.
- **IP allocation quality is decisive:** VPS/shared pools are frequently pre-listed; a single bad neighbor on a shared subnet can poison reputation, and delisting can take **months**. Prefer **dedicated, clean, reputation-controlled IPs**.
- **rDNS/PTR and IPv4** are hard requirements, not nice-to-haves.
- Bounce/DSN handling must be rigorous — unhandled bounces wreck reputation (CAP-DEL/CAP-REP).

**Results (categorized).**
- *Functional/Independence*: We send and receive mail on our own infrastructure — no provider in the path.
- *Deliverability*: PTR/FCrDNS, TLS, queue and bounce hygiene give us the *technical* basis receivers expect.
- *Operational*: Queue visibility, retry, DSN processing, egress separation.
- *Security*: TLS in transit; controlled, authenticated submission.

**Acceptance criteria.**
- `SYS-MTA-001` (MUST) Outbound MTA delivers to external MX over TLS, DKIM-signed, with queue/retry/backoff and DSN/bounce processing into suppression.
- `SYS-MTA-002` (MUST) Inbound MX receives internet mail and hands off to CAP-INB; dual-stack with **IPv4 primary**.
- `SYS-MTA-003` (MUST) Every egress IP has valid **PTR / FCrDNS**; verified by external check.
- `SYS-MTA-004` (MUST) Egress IPs are **clean at allocation** (not on Spamhaus PBL/SBL or major blocklists) and monitored thereafter.
- `SYS-MTA-005` (MUST) Authenticated submission (587/465) + API submission available to our users/apps; unauthenticated relay refused.
- `SYS-MTA-006` (SHOULD) Egress IP pooling / stream separation (transactional vs bulk vs tenant) implemented.
- `SYS-MTA-007` (MUST) 24/7 operational runbook (queue, blocklist, cert, abuse) exists and is owned.

---

### 4.13 CAP-REP — Sender Reputation & Deliverability Authority (Layer L2+) — **NEW, EXISTENTIAL** · *Answers the "authority to send" question*

> **Direct answer to the project's central question.** *"Since our system is not Gmail/Outlook, the IP/domain will not have the authority to send."* The critical correction: **there is no central authority that grants permission to send email, and there never was.** Email is **federated** — anyone can run an MTA and send. SPF/DKIM/DMARC do **not** grant "authority"; they only let you **prove you are who you claim to be.** The real gatekeepers are the **receiving providers** (Gmail, Outlook, Yahoo, iCloud), and they decide what to accept based on **reputation**, which a brand-new platform has **none of** by definition. So the problem is not "getting authority" — it is **earning reputation at systems we do not control, that owe us nothing, and that now *reject* (not just spam-folder) untrusted mail.** This capability is how we do that, and it is the **single highest risk in the program.**

**Objective.** Earn, monitor, and defend **inbox placement** for mail the deployment sends to external receivers — giving **each deploying organization** the tools to manage **its own** IP/domain reputation, meeting the enforced bulk-sender mandate, and making the direct-vs-relay sending mode a **configurable choice**.

> **Does the on-premises, single-org, one-time-license model remove the cold-start reputation problem? (Direct answer.)**
> **Partly — and in your favor — but not entirely, and not by virtue of the business model.** The deployment/commercial model is *irrelevant* to the laws of email deliverability; what matters is **where mail goes, from which IP, from which domain, and how it's authenticated.** Concretely:
> - **Internal mail has no reputation problem at all.** When `alice@acme.com` emails `bob@acme.com` and both are on the same on-prem deployment, the deployment is sender *and* receiver — fully under the org's control. For many organizations this is a large share of all email.
> - **External mail still faces receiver reputation** — but it is now a **much smaller, isolated, per-organization** problem than it would be for a public email provider, because: (a) each org sends from **its own, often already-established, domain** (`acme.com` may already have sending history/reputation); (b) it's **legitimate, low-volume, person-to-person business mail** — the *easiest* category to get delivered, not bulk marketing; (c) the org **controls its own DNS** (clean SPF/DKIM/DMARC/PTR); and (d) **you, the software vendor, do not carry a global shared reputation that one bad customer can ruin** — each deployment is reputationally isolated. That last point is a real structural advantage of on-prem/single-tenant over being a public ESP.
> - **The honest caveat:** an organization's **on-prem sending IP is the practical risk.** Many business/residential/cloud IPs sit in ranges that receivers pre-distrust (e.g., Spamhaus PBL), and a brand-new IP still warms slowly. **For that reason the product's most important deliverability feature is the configurable relay/smart-host option (F2):** an org that can't (or doesn't want to) build its own IP reputation routes outbound through an established service (Amazon SES, Postmark, etc.) **or its existing corporate mail gateway** — sidestepping the IP-reputation problem entirely. This is normal, common practice for on-prem mail and is exactly what "configured as the organisation demands" should mean.
> - **Bottom line:** your job is **not** to "solve deliverability" globally (you're not a public provider). It is to ship a product that gives each org **(1)** rock-solid SPF/DKIM/DMARC + PTR guidance, **(2)** a **configurable direct-or-relay** sending mode, **(3)** warming guidance for direct mode, and **(4)** reputation/deliverability monitoring. That is a far more tractable position than the public-ESP cold-start problem — which is the good news.

**The reality, stated critically (the "results" of the research):**
- **No authority, only reputation.** No registrar, ICANN, Google, or standards body issues "permission to send." You just send; receivers judge you. Reputation is tracked **per sending IP and per sending domain**, accrued from behavior over time.
- **Cold start = zero trust.** *Even with perfect authentication,* new IPs/domains start at zero and are **throttled, deferred, or silently dropped** during a warm-up that lasts **weeks**, with **no dashboard and no support ticket** at the receiver to appeal to. This is the lived experience of every new sender, including Proton/Fastmail-class providers in their early days.
- **Enforcement is now brutal (2025–2026).** Gmail issues **permanent SMTP rejections** (e.g., `5.7.26` for auth failures) since Nov 2025; Microsoft returns **`550 5.7.515`** for unauthenticated bulk senders (since 5 May 2025); Yahoo aligned. **If mail fails to prove identity, it reaches no folder at all.** Compliant senders see ~**89%** inbox placement; non-compliant see **22–34%** routed to spam — *before* the rejection layer.
- **IP allocation is a landmine.** Most VPS/cloud IP pools are already on policy blocklists (e.g., **Spamhaus PBL** explicitly lists ranges that should not send directly); **one bad neighbor** on a shared subnet poisons you; **delisting can take ~3 months.**
- **The uncomfortable core tension (must be said):** **"Zero external dependency" + "reliable inbox placement to Gmail/Outlook at scale, immediately" is essentially contradictory in the short term.** You can have full independence (own IPs) *or* fast, dependable external deliverability (relay through an established reputation) — **not both on day one.** This is the crux of fork **F2**, and the honest center of the answer to the question.

**Features / the solution set (ranked, with trade-offs).**

1. **Get the technical table-stakes perfect (necessary, never sufficient).** Full **SPF + DKIM + DMARC** with alignment (CAP-AUTH), **PTR/FCrDNS** (CAP-MTA), **TLS + MTA-STS**, **RFC 8058 one-click unsubscribe** for any bulk/promotional mail, **DMARC at enforcement** over time, and **BIMI** once enforced. Without these you are rejected outright; with them you are merely *eligible* to build reputation.
2. **Clean, dedicated, reputation-controlled IPs (not shared VPS pools).** Allocate IPs verified clean against Spamhaus/major blocklists; isolate per stream/tenant so one sender can't poison another; monitor continuously with a delisting runbook.
3. **Disciplined warming.** Ramp volume **gradually** (e.g., start ~5–10/day, increase over **4–6 weeks**), sending first to the **most engaged** recipients, keeping **predictable** daily volumes, until reputation stabilizes. Warming is per-IP **and** per-domain.
4. **Engagement + hygiene as first-class signals.** Drive opens/replies/positive signals; suppress hard bounces and complainers; keep **spam complaints < 0.30% (target < 0.10%)** and bounces low; prune unengaged recipients (the leading cause of reputation decay).
5. **Register with every receiver feedback channel you can.** Provider **feedback loops**, postmaster/DMARC report ingestion (our CAP-DEL telemetry), and reputation/allowlisting/**certification programs** (e.g., Validity-class certification) where they materially help — noting some of these are themselves a form of dependency.
6. **The pragmatic middle ground (the path most new operators actually take — fork F2 = relay).** Run our **own platform for everything** (storage, inbound, IMAP/webmail, filtering, admin, identity) **but relay *outbound* to external domains through established reputation-bearing infrastructure** (Amazon SES, Postmark, SparkPost, Mailgun, Resend-class). This **solves deliverability immediately** because we borrow a warmed, monitored reputation — at the cost of a **dependency** for the outbound hop. **Critically, this is a *partial, swappable* dependency:** we keep our domains, DKIM, data, and can move providers or migrate to our own IPs later. *This is my recommended default for an open system that needs to reach Gmail/Outlook reliably soon — adopt relay first, warm our own IPs in parallel, and cut over when our reputation is proven.*
7. **If F2 = own-IP-only (full independence):** accept that early external deliverability **will be poor and slow to improve**, staff the **continuous reputation/abuse operations**, and treat warming + monitoring as a multi-month program. This is legitimate and the most sovereign option — but it must be chosen **with eyes open**, not by assuming correct DNS equals inbox placement.
8. **Closed-system escape hatch (fork F1 = closed).** If the platform only carries mail **between its own users**, we control **both ends**, and the external-reputation problem **largely vanishes** — internal delivery is ours to guarantee. The reputation problem exists **only** to the degree we send to providers we don't control.

**Technology / mechanism.** Reputation is an **emergent, receiver-side score** from authentication results, complaint rate, bounce/spam-trap hits, sending consistency, and engagement — there is no API to set it. We **influence** it via the levers above and **observe** it via DMARC aggregate reports, provider feedback loops, blocklist monitors, and (for any relay we use) the relay's deliverability dashboards. For our *own* platform's inbound reputation decisions we are the receiver (CAP-INB); for *outbound* to others we are the supplicant.

**Technical dependencies.** CAP-MTA (the IPs/MTAs reputation attaches to), CAP-AUTH (the proof-of-identity substrate), CAP-DEL (the monitoring/telemetry), and a decision on **F1/F2** that this capability cannot make for the business.

**Stack.** Clean dedicated egress IPs (+PTR) · DMARC/FBL/blocklist monitoring (CAP-DEL) · warming controller · suppression store · *(if F2=relay)* an established outbound relay integration · *(optional)* a reputation-certification enrollment.

**How it works together.** Perfect auth (CAP-AUTH) on clean IPs (CAP-MTA) → disciplined warming + engagement + hygiene → reputation accrues at receivers → external mail moves from "rejected/spam" to "inbox" over weeks → CAP-DEL telemetry confirms and defends it; **or** we shortcut the cold-start by relaying outbound through a warmed provider (F2) and migrate to our own IPs once proven. **There is no instant path; there is a fast-with-dependency path and a slow-but-sovereign path.**

**Critical notes / gotchas.**
- **You cannot force Gmail/Outlook to trust you.** Plan for an asymmetric relationship you don't control.
- **Independence and instant deliverability conflict** (see core tension). Decide F2 deliberately.
- **Reputation is perishable** — a spike, a dirty list, or a compromised account can undo months of warming in days.
- **Blocklist hits can be silent and slow to clear.** Monitor proactively; have a runbook.
- Certification/allowlisting helps **some** receivers, not all, and is a (minor) dependency.

**Results (categorized).**
- *Deliverability*: External mail reaches the inbox and survives the SMTP-rejection layer — the make-or-break outcome.
- *Strategic clarity*: The independence-vs-deliverability trade is made explicit and chosen, not stumbled into.
- *Operational*: Continuous reputation defense (warming, suppression, blocklist, FBL).
- *Risk*: The program's #1 risk is named, owned, and mitigated rather than discovered in production.

**Acceptance criteria.**
- `SYS-REP-001` (MUST) **F1 (open/closed)** and **F2 (own-IP/relay)** are decided and documented, with the independence-vs-deliverability trade explicitly acknowledged.
- `SYS-REP-002` (MUST, if open) Technical table-stakes complete: SPF+DKIM+DMARC aligned, PTR/FCrDNS, TLS+MTA-STS, one-click unsubscribe for bulk; verified by external test to Gmail/Outlook/Yahoo seeds.
- `SYS-REP-003` (MUST, if own-IP) Clean dedicated egress IPs (blocklist-checked), a **documented warming plan** (multi-week ramp), and blocklist + DMARC + FBL monitoring with a delisting runbook.
- `SYS-REP-004` (MUST, if relay) The outbound relay is integrated, our domains/DKIM retained, a **migration-to-own-IP path** documented, and the dependency recorded as accepted.
- `SYS-REP-005` (MUST) Spam-complaint rate held **< 0.30% (target < 0.10%)**; suppression of bounces/complainers automated (ties CAP-DEL).
- `SYS-REP-006` (SHOULD) Seed/inbox-placement testing across major receivers on a cadence; reputation trend monitored; campaigns/sends paused on degradation.
- `SYS-REP-007` (SHOULD) Reputation/certification/allowlisting programs evaluated and adopted where they materially help.
- `SYS-REP-008` (MUST, if closed) Internal-only delivery guarantees documented; external sending either disabled or explicitly scoped with CAP-REP applied to those flows.

---

### 4.14 CAP-MBX — Mailbox & Core End-User Mail Services (Gmail/Workspace-class feature set) — **NEW · ALL FEATURES MUST**

> **Why this capability.** The infrastructure capabilities (CAP-MTA, CAP-AUTH, CAP-REP, CAP-INB, etc.) exist to *serve this*: the **complete day-to-day email experience** a user expects from a high-end Gmail-Business / Google-Workspace / Microsoft-365-class service. This capability **enumerates that full feature set as mandatory (MUST)** — per the explicit requirement that *all* such features be present in the application. Features here are realized in the UI by Document 2 and stored/transported by the capabilities above. **Unless a row says otherwise, every feature in the tables below is MUST.**

**Objective.** Deliver, on our platform, the **entire standard end-user mail feature set** of a top-tier commercial mail service — mailbox, the full folder/label model, compose/read/organize, search, filters, personalization, contacts, calendar, and multi-client access — so a deploying organization's users get parity with what they expect from Gmail/Workspace, configurable by the admin.

**Feature set (normative — all MUST unless noted).**

**A. Mailbox, accounts & identities**
| ID | Feature |
|---|---|
| SYS-MBX-A1 | Per-user **mailbox provisioning** on the organization's domain (create/suspend/delete, by admin) |
| SYS-MBX-A2 | **Storage quota** per mailbox with usage display; admin-configurable quotas |
| SYS-MBX-A3 | **Aliases** (multiple addresses → one mailbox) and **send-as / multiple identities** (send from alias/identity) |
| SYS-MBX-A4 | **Delegation** (grant another user access to a mailbox) and shared-mailbox membership (ties CAP-SMB) |
| SYS-MBX-A5 | Per-user **settings/preferences** store |

**B. Folder & label model (system + custom)**
| ID | Feature |
|---|---|
| SYS-MBX-B1 | **System folders**: Inbox, Sent, Drafts, Outbox, Spam/Junk, Trash/Bin, Archive |
| SYS-MBX-B2 | **Custom folder creation** incl. **nested/sub-folders** (create, rename, move, delete) |
| SYS-MBX-B3 | **Labels/tags** (Gmail-style, *many per message*), user-created, **with colors**; apply/remove |
| SYS-MBX-B4 | **Stars / flags** and **Important / priority** markers |
| SYS-MBX-B5 | **Categories / inbox sections** (Primary/Social/Promotions-style tabs) — *SHOULD* (high-tier nicety) |
| SYS-MBX-B6 | **Move/copy** messages between folders; bulk re-labeling |

**C. Composition & sending**
| ID | Feature |
|---|---|
| SYS-MBX-C1 | **Compose, Reply, Reply-All, Forward** |
| SYS-MBX-C2 | **Rich-text editor** (formatting, lists, inline images, hyperlinks) + plain-text mode |
| SYS-MBX-C3 | **Attachments** (add/preview/download; large-file handling, optional store-as-link) |
| SYS-MBX-C4 | **Drafts with autosave**; resume editing |
| SYS-MBX-C5 | **Scheduled send** (send later) |
| SYS-MBX-C6 | **Undo send** (cancellation window) |
| SYS-MBX-C7 | **Templates / canned responses** |
| SYS-MBX-C8 | **Multi-send / mail merge** (personalized bulk one-to-one) — high-tier |
| SYS-MBX-C9 | **Confidential / expiring mode** (no-forward/expiry/revoke; ties CAP-SEC) |
| SYS-MBX-C10 | **Spell-check / proofreading**; **read receipts** (*SHOULD*, admin-toggle) |
| SYS-MBX-C11 | CC/BCC, recipient validation, reply-to control |

**D. Reading & organizing**
| ID | Feature |
|---|---|
| SYS-MBX-D1 | **Conversation/threading view** with toggle to flat/message view |
| SYS-MBX-D2 | **Read/unread**, mark read/unread, **mark important** |
| SYS-MBX-D3 | **Snooze** (defer a message to reappear later) |
| SYS-MBX-D4 | **Archive**; **Mark as spam / not spam**; **Delete / restore from Trash** |
| SYS-MBX-D5 | **Bulk actions** (multi-select → move/label/delete/mark) |
| SYS-MBX-D6 | **Print**, **download (.eml)**, **show original / headers** |
| SYS-MBX-D7 | Pin / pin-to-top (*SHOULD*) |

**E. Search & filtering**
| ID | Feature |
|---|---|
| SYS-MBX-E1 | **Full-text search** across the whole mailbox (subject/body/attachments-metadata) |
| SYS-MBX-E2 | **Advanced search** (from, to, subject, date range, has-attachment, folder, label, size, read state) |
| SYS-MBX-E3 | **Search operators** + **saved searches** |
| SYS-MBX-E4 | **Filters / rules** (conditions → auto-label, move, forward, delete, mark, star, categorize) |

**F. Personalization & automation**
| ID | Feature |
|---|---|
| SYS-MBX-F1 | **Signatures** (multiple, per-identity, rich-text) |
| SYS-MBX-F2 | **Vacation responder / auto-reply** (date range; internal-vs-external scope) |
| SYS-MBX-F3 | **Auto-forwarding** (per-user, subject to admin policy) |
| SYS-MBX-F4 | **Themes / density / layout**, reading-pane options |
| SYS-MBX-F5 | **Keyboard shortcuts** (configurable) |
| SYS-MBX-F6 | **Notification preferences**; **language/locale** |

**G. Contacts / address book (Workspace-class)** — *summary; specified in full as **CAP-CON (§4.16)***
| ID | Feature |
|---|---|
| SYS-MBX-G1 | **Personal contacts** (CRUD) |
| SYS-MBX-G2 | **Organization directory / global address list** (auto-populated from CAP-ADM directory) |
| SYS-MBX-G3 | **Contact groups/labels**; **autocomplete** from contacts + directory |
| SYS-MBX-G4 | **Import/export** (vCard / CSV) |

**H. Calendar & scheduling (included in high-tier Workspace; in scope)** — *summary; specified in full as **CAP-CAL (§4.15)***
| ID | Feature |
|---|---|
| SYS-MBX-H1 | **Calendar** with events, reminders, recurring events |
| SYS-MBX-H2 | **Meeting invites / RSVP** from mail; free/busy & scheduling |
| SYS-MBX-H3 | Shared/team calendars; resource booking — *SHOULD* (high-tier) |
| *Note* | *Calendar is a substantial sub-system; it is in scope as a high-tier feature but MAY be delivered as a distinct module phase after core mail.* |

**I. Client access (multi-protocol)**
| ID | Feature |
|---|---|
| SYS-MBX-I1 | **Webmail** (primary UI — Document 2) |
| SYS-MBX-I2 | **IMAP** + **POP** access for desktop clients (Outlook, Apple Mail, Thunderbird) |
| SYS-MBX-I3 | **SMTP submission** for sending from external clients (authenticated) |
| SYS-MBX-I4 | **Mobile access** (responsive web and/or app; sync protocol — JMAP/ActiveSync-class *SHOULD*) |
| SYS-MBX-I5 | **API access** to mailbox (read/send/modify/labels) for integrations (ties CAP-INT) |

**Technology / mechanism.** Mailboxes and folders/labels are stored in our mailbox datastore (IMAP-folder model + label/tag overlay); message ops are transactions against that store; search is backed by a full-text index; filters/rules are a server-side rules engine evaluated on delivery and on demand; client access is served via webmail, **IMAP/POP/SMTP-submission**, and API; calendar/contacts are companion stores (CalDAV/CardDAV-class) integrated into the UI. All of this is **ours** — no Google/Microsoft service in the path.

**Technical dependencies.** CAP-MTA (transport), CAP-AUTH/CAP-REP (sending), CAP-INB (inbound/spam → Spam folder), CAP-SEC (encryption/confidential mode), CAP-ADM (directory for global address list), CAP-CMP (retention applies to mailbox content), CAP-WAM (admin configures features/quotas/policies), Document 2 (the UI that exposes all of this).

**Stack.** Mailbox datastore · folder/label model · full-text search index · rules/filters engine · contacts (CardDAV-class) + calendar (CalDAV-class) stores · webmail + IMAP/POP/SMTP-submission + API access layer.

**How it works together.** Inbound mail (CAP-MTA→CAP-INB) lands in the mailbox and is filed by folder/label/filters; the user reads (threaded), organizes (folders/labels/stars/snooze), searches, and composes/sends (CAP-MTA→CAP-REP); personalization (signatures/vacation/themes), contacts, and calendar round out the experience; the admin (CAP-WAM) toggles features, sets quotas, and applies policy. **This is the product the user actually touches; everything else exists to make it work and be trusted.**

**Results (categorized).**
- *Functional/Parity*: Full high-tier mail experience — folders (system + custom), labels, compose/read/organize, search, filters, personalization, contacts, calendar, multi-client.
- *Adoption*: Users get what they expect from Gmail/Workspace, easing migration.
- *Operational*: Admin-configurable feature set and quotas per deployment.
- *Independence*: Entire experience delivered by our platform, no provider dependency.

**Acceptance criteria.**
- `SYS-MBX-001` (MUST) **All Section A–G and I features above are implemented** and exposed in the UI (Document 2); each is demonstrable end-to-end.
- `SYS-MBX-002` (MUST) **System folders + custom (incl. nested) folders + multi-label tagging with colors** all work, including move/copy and bulk operations.
- `SYS-MBX-003` (MUST) Compose suite complete: reply/all/forward, rich-text+attachments, drafts/autosave, **scheduled send**, **undo send**, templates, confidential mode.
- `SYS-MBX-004` (MUST) **Search (full-text + advanced + operators)** and **filters/rules** function across the mailbox.
- `SYS-MBX-005` (MUST) Personalization complete: **signatures, vacation responder, auto-forward (policy-gated), themes/density, shortcuts, notifications, locale**.
- `SYS-MBX-006` (MUST) **Contacts + organization directory/global address list** with autocomplete and import/export.
- `SYS-MBX-007` (MUST) **Client access**: webmail **and** IMAP/POP **and** authenticated SMTP submission **and** mobile; API available.
- `SYS-MBX-008` (SHOULD/MUST-phased) **Calendar & scheduling** delivered (MAY be a distinct module phase after core mail, but is in scope as a high-tier feature).
- `SYS-MBX-009` (MUST) Every CAP-MBX feature is **admin-configurable/policy-gated** where appropriate (CAP-WAM) — e.g., disable POP, restrict auto-forward, set quotas, set retention.

---

### 4.15 CAP-CAL — Calendar & Scheduling (CalDAV-class) (Layer L3/L6) — **NEW · full sub-system**

> **Why a full capability.** In CAP-MBX, calendar appeared as a high-tier feature row (Section H). A calendar is in reality a **substantial sub-system** — nearly a product in itself — so it is specified here in full. It is **ours**, standards-based, and interoperates with external calendars (Google/Microsoft) via internet standards, with **no dependency** on them.

**Objective.** Provide complete calendaring on our platform — personal and shared calendars, one-off and recurring events, invitations/RSVP, free/busy and scheduling, and resource booking — tightly integrated with mail and synchronizable by standard clients.

**Features (MUST unless noted).**
| ID | Feature |
|---|---|
| SYS-CAL-A1 | **Multiple calendars per user** (e.g., personal, work, project); create/rename/color/delete |
| SYS-CAL-A2 | **Event CRUD**: title, time, location, description, attachments, guests, visibility, color |
| SYS-CAL-A3 | **Recurring events** (RRULE: daily/weekly/monthly/yearly, intervals, counts/until) with **per-instance exceptions** |
| SYS-CAL-A4 | **All-day & multi-day** events; **time-zone-aware** scheduling incl. DST handling |
| SYS-CAL-A5 | **Invitations & RSVP** — send invites to attendees, collect Accept/Decline/Tentative, track responses |
| SYS-CAL-A6 | **Free/busy lookup** across the organization; **scheduling assistant** to find common availability |
| SYS-CAL-A7 | **Reminders/notifications** (email + in-app + push), multiple per event, configurable lead time |
| SYS-CAL-A8 | **Shared calendars** + **delegation** (manage another's calendar) with permission levels (free/busy-only, read, write, manage) |
| SYS-CAL-A9 | **Resource booking** — rooms/equipment as bookable resources with conflict prevention (double-book blocking) |
| SYS-CAL-A10 | **Views**: day / week / month / agenda / multi-calendar overlay; **working hours** |
| SYS-CAL-A11 | **Import/export `.ics`**; subscribe to external iCal feeds (read-only) — *SHOULD* |
| SYS-CAL-A12 | **CalDAV sync** for external clients (Apple Calendar, Thunderbird, Outlook) and **mobile sync** |

**Technology / mechanism.**
- **Data model:** **iCalendar (RFC 5545)** (`VEVENT`/`VTODO`, `RRULE`, `VTIMEZONE`); recurrence via **RRULE** with `EXDATE`/`RECURRENCE-ID` for exceptions.
- **Scheduling:** **iTIP (RFC 5546)** defines the REQUEST/REPLY/CANCEL workflow; **iMIP (RFC 6047)** carries those as **email** invitations through **our MTA** (CAP-MTA) — which is how invites interoperate with *any* standards-compliant calendar (Google/Microsoft included) with no dependency on them.
- **Client sync:** **CalDAV (RFC 4791)** + scheduling extensions (**RFC 6638**) expose calendars to desktop/mobile clients.
- **Free/busy:** computed from attendees' events (internal directory); cross-org free/busy via iCalendar Free/Busy where supported.
- **Storage:** our calendar store holds iCalendar objects; a **reminder/notification scheduler** fires alerts; a **resource directory** governs bookable rooms/equipment.

**Technical dependencies.** CAP-MTA (send/receive iMIP invites), CAP-MBX (invites arrive as mail; "add to calendar" from a message), CAP-AUTH (invitation mail is authenticated so it isn't spam-foldered), CAP-ADM (directory for attendees, resources, and free/busy), CAP-WAM (admin configures resources, sharing/visibility policy), Document 2 (calendar UI).

**Stack.** Calendar store (iCalendar objects) · scheduling engine (iTIP/iMIP) · free/busy service · CalDAV endpoint (+RFC 6638) · resource/room directory · reminder/notification scheduler.

**How it works together.** A user creates an event and adds guests → our scheduling engine emits **iMIP REQUEST** invites via our MTA → attendees (internal or external) **RSVP**, and replies are parsed back to update responses → **free/busy** reflects the booking and the **scheduling assistant** uses it → **reminders** fire before the event → external clients keep in sync over **CalDAV** → **resources** are booked through the resource directory with double-book prevention. **Calendaring is delivered natively and interoperates with the outside world purely through internet standards.**

**Critical notes / gotchas.**
- **Recurrence + time zones + DST are notoriously hard** — get `RRULE`/`EXDATE`/`RECURRENCE-ID` and `VTIMEZONE` right or events drift; this is the classic calendar bug source.
- **Interop hinges on standards-compliant iMIP/iCalendar** — malformed invites fail silently against Google/Microsoft; test against real external calendars.
- **Resource double-booking** must be prevented atomically (concurrent booking race).
- **Cross-org free/busy** is limited by what the other side exposes; don't assume availability data for external attendees.
- A calendar is a **large build** — budget for it as a sub-system, not a feature toggle (it MAY ship as a phase after core mail, per SYS-MBX-008).

**Results (categorized).**
- *Functional/Parity*: Full calendaring (events, recurrence, invites/RSVP, free/busy, resources, sharing) equivalent to high-tier Workspace.
- *Interop*: Works with external invitees and standard clients via iCalendar/iTIP/iMIP/CalDAV — no provider dependency.
- *Operational*: Admin-managed resources, sharing, and visibility policy.
- *Adoption*: Users get the calendar they expect alongside mail.

**Acceptance criteria.**
- `SYS-CAL-001` (MUST) Event CRUD incl. **recurring events with exceptions** and correct **time-zone/DST** behavior.
- `SYS-CAL-002` (MUST) **Invitations/RSVP** interoperate end-to-end with at least one external calendar provider via iMIP/iCalendar (send + receive + response tracking).
- `SYS-CAL-003` (MUST) **Free/busy + scheduling assistant** work across the organization's users.
- `SYS-CAL-004` (MUST) **Shared calendars + delegation** with the permission levels above.
- `SYS-CAL-005` (MUST) **Resource booking** with atomic double-book prevention.
- `SYS-CAL-006` (MUST) **CalDAV sync** verified with a standard desktop client; **mobile** sync available.
- `SYS-CAL-007` (MUST) **Reminders/notifications** fire reliably across email/in-app/push.
- `SYS-CAL-008` (SHOULD) `.ics` import/export and read-only external feed subscription.
- `SYS-CAL-009` (MUST) Calendar features are **admin-configurable/policy-gated** (resources, external sharing, visibility) via CAP-WAM.

---

### 4.16 CAP-CON — Contacts & Address Book (CardDAV-class) (Layer L3/L6) — **NEW · full sub-system**

> **Why a full capability.** In CAP-MBX, contacts appeared as a feature row (Section G). Contacts + the organization **global address list (GAL)** are a real sub-system spanning personal data and the directory, so they are specified here in full — **ours**, standards-based (vCard/CardDAV), directory-backed, with **no provider dependency**.

**Objective.** Provide a complete contacts/address-book service — personal contacts, an auto-populated organization global address list, groups, autocomplete, de-duplication, and standard-client sync — integrated with compose and the directory.

**Features (MUST unless noted).**
| ID | Feature |
|---|---|
| SYS-CON-A1 | **Personal contacts CRUD** with rich fields: display/structured name, **multiple** emails/phones/addresses, organization/title, birthday, notes, **photo**, custom fields |
| SYS-CON-A2 | **Organization directory / Global Address List (GAL)** auto-populated from the CAP-ADM directory (all mailboxes/groups), kept in near-real-time sync |
| SYS-CON-A3 | **Contact groups / labels** (user-defined), used as send-to lists |
| SYS-CON-A4 | **Autocomplete** in compose from personal contacts + GAL + recently/frequently contacted |
| SYS-CON-A5 | **De-duplication & merge** (detect and merge duplicate contacts) |
| SYS-CON-A6 | **Import/export** (vCard `.vcf` and CSV) |
| SYS-CON-A7 | **Auto-collected / "other" contacts** (people emailed but not saved) — *SHOULD*, policy-gated |
| SYS-CON-A8 | **Contact sharing / delegation** (share a contact list; manage another's contacts) — *SHOULD* |
| SYS-CON-A9 | **CardDAV sync** for external clients (Apple Contacts, Thunderbird, Outlook) and **mobile sync** |
| SYS-CON-A10 | **Search** across all contact fields |

**Technology / mechanism.**
- **Data model:** **vCard (RFC 6350)** for contact objects.
- **Client sync:** **CardDAV (RFC 6352)** exposes personal address books (and, read-only, the GAL) to desktop/mobile clients.
- **GAL:** a **directory-backed view** — the organization directory (CAP-ADM, LDAP/SCIM-backed) is projected as a read-only global address list; visibility of fields is policy-controlled.
- **Autocomplete:** an index over personal contacts + GAL + recent-recipient history, ranked by frequency/recency.
- **Storage:** our contacts store holds vCard objects; a **dedup/merge** service maintains hygiene.

**Technical dependencies.** CAP-ADM (directory is the source of the GAL), CAP-MBX (autocomplete in compose; "add sender to contacts"; groups as send-to lists), CAP-WAM (admin sets GAL field visibility, sharing/auto-collect policy), Document 2 (contacts UI).

**Stack.** Contacts store (vCard objects) · CardDAV endpoint · directory-backed GAL view · autocomplete index · dedup/merge service · vCard/CSV import-export.

**How it works together.** The directory (CAP-ADM) **auto-populates the GAL**, so every employee/group is addressable without manual entry → users maintain **personal contacts** and **groups** → **compose autocompletes** from GAL + personal + recent → **dedup/merge** keeps the book clean → external clients sync personal contacts via **CardDAV**, and **import/export** moves data via vCard/CSV. **Address-book and directory are unified and delivered natively.**

**Critical notes / gotchas.**
- **GAL freshness:** the global address list MUST track directory changes promptly (new hires/departures) — stale GAL = mis-sent mail.
- **Privacy/visibility:** which directory fields appear in the GAL is a policy decision (e.g., hide personal mobile) — must be admin-controlled.
- **De-dup/merge UX** is fiddly (don't silently lose fields on merge).
- **CardDAV interop** quirks across clients — test with real desktop/mobile clients.
- **Large directories** need efficient autocomplete/search (index, pagination).

**Results (categorized).**
- *Functional/Parity*: Full contacts + GAL + groups + autocomplete equivalent to high-tier Workspace.
- *Interop*: vCard/CardDAV sync with standard clients — no provider dependency.
- *Operational*: Directory-driven GAL with admin-controlled visibility; import/export.
- *Adoption*: Familiar address-book experience integrated with compose.

**Acceptance criteria.**
- `SYS-CON-001` (MUST) Personal contacts CRUD with the rich fields above; **search** across fields.
- `SYS-CON-002` (MUST) **GAL auto-populated** from the directory and refreshed in near-real-time; field visibility is policy-controlled.
- `SYS-CON-003` (MUST) **Autocomplete** in compose draws from personal + GAL + recent contacts.
- `SYS-CON-004` (MUST) **Contact groups** usable as send-to lists.
- `SYS-CON-005` (MUST) **Import/export** via vCard and CSV.
- `SYS-CON-006` (MUST) **CardDAV sync** verified with a standard desktop client; **mobile** sync available.
- `SYS-CON-007` (SHOULD) **De-duplication/merge** without field loss.
- `SYS-CON-008` (MUST) Contact/GAL features are **admin-configurable/policy-gated** (visibility, sharing, auto-collect) via CAP-WAM.

---

## 5. Non-Functional Requirements (CAP-NFR)

| ID | Category | Requirement | Target / Note `[VERIFY limits]` |
|---|---|---|---|
| SYS-NFR-001 | Sending capacity | Per-user send limit respected | Per-mailbox send limits are **set by our platform policy** and **configurable per deployment** (e.g., a rolling-24-hour cap, recipients-per-message cap, external-recipient cap, and a per-API/SMTP cap). Aliases, delegated sends, and vacation responder **count toward** the limit. *(We choose sane defaults; the org tunes them.)* |
| SYS-NFR-002 | Bulk capacity | Relay for app/bulk send | Our SMTP relay/submission supports a **configurable bulk cap** for app/bulk send, counted separately from per-mailbox limits. |
| SYS-NFR-003 | Attachments | Size handling | **25 MB send / 50 MB receive**; encoding adds ~33%; larger files auto-convert to Drive links. |
| SYS-NFR-004 | Storage | Pooled quota sized to retention | Per-tier pooled storage; monitor aggregate consumption; plan for retention growth. |
| SYS-NFR-005 | Deliverability | Spam-rate ceiling | Spam-complaint rate (our telemetry / DMARC / FBL) **< 0.30%** (target **< 0.1%**); 0.3%+ materially harms inbox placement. |
| SYS-NFR-006 | Availability | **Our** uptime SLO | Availability is **our responsibility** — we run the MTAs and storage. Define and monitor an uptime SLO; provide HA across nodes (CAP-MTA); there is **no third-party SLA to inherit**. |
| SYS-NFR-007 | Scalability (architecture) | Concurrent handlers | Delegation/native shared inbox: ~**40 concurrent** delegates recommended (1,000 configurable). Beyond this, third-party layer required. |
| SYS-NFR-008 | Security posture | Enforced baseline | 2SV enforced; OAuth-only; TLS/MTA-STS; Safety on; (Enterprise) DLP + CAA. |
| SYS-NFR-009 | Observability | Traceability | Our log search / message tracing; audit logs to our analytics warehouse; DMARC `rua` monitoring. |
| SYS-NFR-010 | Propagation | Change windows | DNS 30–60 min (≤72 hr worst case); routing up to 24 hr; plan changes accordingly. |
| SYS-NFR-011 | Recoverability | Backup posture | Our archival is **not** backup; if point-in-time restore is required, a **separate backup/restore capability** MUST be provided. |
| SYS-NFR-012 | Data residency | Regional requirements | If data-region controls are required, confirm tier support (Data Regions) at build time. |
| SYS-NFR-013 | Deliverability | Inbox-placement & compliance | Treat ~83–84% industry inbox placement as the problem being solved; **our telemetry compliance all-pass** and spam rate **< 0.30% (target < 0.10%)** are hard operating targets; a failure risks **SMTP rejection** at external receivers (enforcement live since Nov 2025). `[VERIFY]` |
| SYS-NFR-014 | Deliverability latency | Feedback lag | External provider dashboards lag **24–48 h** and are **provider-specific**; reputation is not a single visible score — diagnosis is process-based (our compliance checks + spam rate + delivery errors + DMARC). Plan monitoring cadence accordingly. |
| SYS-NFR-015 | Inbound scanning latency | Security vs speed | **Our attachment sandbox** can delay delivery (configurable, ≈ minutes); enhanced pre-delivery scanning adds latency. Roll out by OU; document acceptable delay. |
| SYS-NFR-016 | Inbound retention | Quarantine vs archival | Quarantined mail is deleted at the end of its **configurable window**; retaining inbound (incl. spam) longer **requires our archival** + complete-capture journaling. |
| SYS-NFR-017 | Threat-block efficacy | Bar to meet | Industry leaders block **>99.9%** of threats (the bar we target); build our engine on **proven components** and add specialist layers only as *augmentation* without raising false-positive loss of legitimate mail. |

---

## 6. Dependency Graph & Build Sequence (CAP-SEQ)

**This sequence is a hard requirement.** Building out of order causes silent failures (e.g., raising DMARC before DKIM blocks legitimate mail).

```
STAGE 0 — Platform genesis & strategic forks (NEW — do first)
  0.1 Decide F1 open/closed, F2 own-IP/relay, F3 tenancy,    [SYS-REP-001]
      F4 scale (these change everything downstream)
  0.2 Bootstrap genesis super-admin (root of trust)          [SYS-FND / §2.3]
  0.3 Stand up our MTAs (outbound+inbound), clean IPs+PTR     [SYS-MTA-001..004]
  0.4 Our admin console + identity/directory online          [SYS-WAM / CAP-ADM]

STAGE 1 — Foundation
  1.1 Enable feature modules (top-tier set; internal flags)  [SYS-FND-002]
  1.2 Verify domain via OUR token + verifier                 [SYS-FND-001]
  1.3 Define OU tree + configuration groups                  [SYS-FND-003]
  1.4 Point MX at OUR servers; remove legacy MX              [SYS-TRN-001]
  1.5 Verify inbound receipt on our MTA                      [SYS-TRN-002 / SYS-MTA-002]

STAGE 2 — Authentication (do BEFORE heavy sending)
  2.1 Publish SPF (single record, ≤10 lookups)             [SYS-AUTH-001]
  2.2 Generate + sign with 2048-bit DKIM (our keys)         [SYS-AUTH-002]
  2.3 Publish DMARC p=none + monitored rua                 [SYS-AUTH-003/004]
  2.4 (read reports) → quarantine → reject                  [SYS-AUTH-003]
  2.5 MTA-STS testing → enforce; TLS-RPT                    [SYS-AUTH-005]

STAGE 2B — Outbound deliverability + REPUTATION (continuous, existential)
  2B.0 Execute F2 path: warm OUR IPs, or integrate relay     [SYS-REP-003/004]
  2B.1 Our reputation/deliverability telemetry              [SYS-DEL-001/002]
  2B.2 Spam rate < 0.30% (target < 0.10%); suppression      [SYS-DEL-003/004 · SYS-REP-005]
  2B.3 Warming plan + stream separation before volume       [SYS-DEL-005 · SYS-REP-003]
  2B.4 Blocklist/DNSBL monitoring + delisting runbook       [SYS-DEL-006]
  2B.5 Seed/inbox-placement testing to major receivers      [SYS-REP-006]

STAGE 3 — Shared mailbox (application feature)
  3.1 Select primary architecture (+ fallback)             [SYS-SMB-001/002]
  3.2 Create the shared mailbox on our platform            [SYS-SMB-*]
  3.3 Configure send-from-team-address                     [SYS-SMB-003]
  3.4 Add aliases / send-as as needed                      [§4.4.E]

STAGE 3B — Core mailbox features (the Gmail/Workspace-class set, all MUST)
  3B.1 Mailboxes, quotas, aliases, identities, delegation  [SYS-MBX-A*]
  3B.2 Folder/label model: system + custom/nested + labels [SYS-MBX-B*]
  3B.3 Compose suite: reply/fwd/draft/schedule/undo/templ  [SYS-MBX-C*]
  3B.4 Read/organize: threading/snooze/star/bulk/archive   [SYS-MBX-D*]
  3B.5 Search (full-text+advanced) + filters/rules         [SYS-MBX-E*]
  3B.6 Personalization: signatures/vacation/themes/locale  [SYS-MBX-F*]
  3B.7 Contacts + org global address list (full)           [CAP-CON / SYS-CON-*]
  3B.8 Client access: webmail+IMAP/POP+SMTP+mobile+API     [SYS-MBX-I*]
  3B.9 Calendar & scheduling (full, phased sub-system)     [CAP-CAL / SYS-CAL-*]

STAGE 4 — Security
  4.1 Enforce 2SV/passkeys (admins first)                  [SYS-SEC-001]
  4.2 Turn on our anti-spoofing safety controls            [SYS-SEC-002]
  4.3 Govern submission/IMAP/POP/OAuth access              [SYS-SEC-003]
  4.4 DLP rules; context-aware access (our engine)         [SYS-SEC-004/005]
  4.5 Client-side / E2E encryption option                  [SYS-SEC-006]

STAGE 4B — Inbound validation, filtering & quarantine
  4B.1 Inbound SPF/DKIM/DMARC/ARC verification + safety     [SYS-INB-001]
  4B.2 Our spam engine on; MINIMIZE allowlists/gateway      [SYS-INB-002]
  4B.3 Pre-delivery scan + attachment sandbox (our)         [SYS-INB-003]
  4B.4 Configure inbound quarantine + review workflow       [SYS-INB-004]
  4B.5 Inbound retention via our archival service           [SYS-INB-005]
  4B.6 Disposition logging (our log search/audit)           [SYS-INB-006]

STAGE 5 — Compliance (our archival/Vault-equivalent)
  5.1 Stand up our archival/retention service              [SYS-CMP-001]
  5.2 Retention rules + complete-capture journaling        [SYS-CMP-002/003]
  5.3 Hold + eDiscovery dry-run                            [SYS-CMP-004]
  5.4 Compliance footer (if legally required)              [SYS-CMP-006]

STAGE 6 — Administration, Admin Module & Integration
  6.1 Provisioning (our directory-sync/SSO/SCIM)           [SYS-ADM-001]
  6.2 Admin Module operating model (sections)              [SYS-WAM-001/002]
  6.3 Our security center + activity rules                 [SYS-WAM-003]
  6.4 Reporting + alerting + log export                    [SYS-WAM-004]
  6.5 Verify message tracing; posture review               [SYS-WAM-005/006]
  6.6 Endpoint posture                                     [SYS-ADM-003]
  6.7 Migrate existing mail into our platform              [SYS-INT-001]
  6.8 Integrate apps/CRM/relay — fold into SPF/DKIM        [SYS-INT-002/003]
  6.9 Billing/subscription admin (if multi-tenant, F3)     [WAM-14]

STAGE 7 — Optional brand & scale
  7.1 BIMI (after DMARC enforcement) + VMC                 [SYS-AUTH-006]
  7.2 Migrate relay → own IPs once reputation proven (F2)  [SYS-REP-004]
  7.3 (Build path) custom app-admin module                 [SYS-WAM-007]
```

---

## 7. Results Traceability Matrix (cause → effect → result)

| Configure (cause) | Mechanism (effect) | Result (categorized) | Reqs |
|---|---|---|---|
| Verify domain | Proof of control | *Functional*: user/DKIM creation unlocked | SYS-FND-001 |
| MX → our receiving MTA | Inbound routing | *Functional*: domain receives mail | SYS-TRN-001/002 |
| SPF | IP authorization check | *Deliverability/Security*: spoofing reduced | SYS-AUTH-001 |
| DKIM 2048-bit | Signature verify | *Deliverability*: tamper-proof, forwarding-resilient; DMARC alignment | SYS-AUTH-002 |
| DMARC reject + rua | Alignment + enforcement + reporting | *Security*: domain spoofing blocked; *Operational*: sender visibility | SYS-AUTH-003/004 |
| MTA-STS enforce | Required inbound TLS | *Security*: anti-downgrade/MITM | SYS-AUTH-005 |
| BIMI + VMC | Verified logo/checkmark | *Brand*: trust, phishing deterrence | SYS-AUTH-006 |
| Shared architecture | Group/delegation/native/3rd-party | *Functional*: accountable shared handling | SYS-SMB-001/003 |
| Aliases + send-as | Alt addresses → inbox | *Cost*: free dept addresses, no licenses | §4.4.E |
| Routing (dual/split/catch-all/footer) | Mail-flow rules | *Operational/Compliance*: archival, hybrid, no-lost-mail, disclaimers | SYS-TRN-003/004 |
| 2SV/passkeys enforced | Second factor | *Security*: takeover risk cut | SYS-SEC-001 |
| Context-aware access engine | Posture-based access | *Security*: Zero-Trust conditional access | SYS-SEC-005 |
| Our DLP engine | Content scan → block | *Security/Compliance*: exfiltration prevented | SYS-SEC-004 |
| Our archival service | Retention + holds + export | *Compliance*: eDiscovery, survives departure | SYS-CMP-001..004 |
| SMTP relay / our API | Authenticated app send | *Functional/Operational*: apps send as domain | SYS-INT-002/003 |
| Our deliverability telemetry + suppression + warming | Reputation built, complaints attributed | *Deliverability*: external mail inboxed, not spam/rejected | SYS-DEL-001..007 |
| Inbound auth verification + quarantine + archival | Validate, hold-for-review, retain | *Security/Validation/Compliance*: inbound validated, spam identified & handled, all mail retained + audited | SYS-INB-001..006 |
| Security center + investigation tool | Hunt, view-with-justification, bulk-delete | *Security/Operational*: threat triage + bulk remediation + posture | SYS-WAM-003 |
| Admin Module operating model | Sectioned, least-privilege control plane | *Operational/Governance*: one pane, role-gated, auditable | SYS-WAM-001/002 |
| Our MTAs (outbound+inbound) + PTR/TLS | We run the mail servers | *Independence/Functional*: send/receive with no provider in path; *Deliverability*: infra hygiene | SYS-MTA-001..007 |
| Reputation system (warming/clean IPs/relay) | Earn receiver trust over time | *Deliverability*: external inbox placement, survives SMTP-reject; *Strategic*: independence-vs-deliverability chosen | SYS-REP-001..008 |
| Genesis super-admin bootstrap | First setup = root of trust, then grantable | *Independence/Security*: no inherited admin; we are the root of trust | §2.3 / SYS-FND |
| Our-platform domain verification | Our token + our verifier | *Independence*: no Google in verification; DNS stays neutral | SYS-FND-001 |
| Core mailbox feature set (CAP-MBX) | Folders/labels/compose/search/filters/clients | *Parity/Adoption*: full Gmail/Workspace-class experience, admin-configurable | SYS-MBX-001..009 |
| Calendar & scheduling (CAP-CAL) | Events/recurrence/invites/free-busy/resources, CalDAV | *Parity/Interop*: native calendaring, standards-based external interop | SYS-CAL-001..009 |
| Contacts & address book (CAP-CON) | Personal contacts + directory GAL + autocomplete, CardDAV | *Parity/Interop*: native address book, vCard/CardDAV sync | SYS-CON-001..008 |
| On-prem single-org deployment | One install = one org = one domain | *Independence/Isolation*: no shared reputation/tenancy; org owns its data & sending | §1.1 / F1–F4 |
| Configurable direct-or-relay sending | Org chooses own-IP or smart-host | *Deliverability*: tractable per-org reputation; relay sidesteps IP cold-start | SYS-REP-001/004 |

---

## 8. Critical Caveats & Risks (CAP-RISK)

| ID | Risk | Severity | Mitigation | Owner |
|---|---|---|---|---|
| RISK-01 | **No DNS access** to publish records | Blocking | Confirm DNS control before project start; obtain delegated zone | Admin |
| RISK-02 | **Legacy MX left in place** → split/lost mail | High | Remove all legacy/non-platform MX; verify with lookup | Admin |
| RISK-03 | **DMARC raised before DKIM works** → legitimate mail blocked | High | Enforce sequence (Stage 2); stage p=none→quarantine→reject with report review | Admin |
| RISK-04 | **Native shared options lack collision detection** → duplicate/missed replies at scale | High | For volume/SLA needs, adopt third-party layer pre-launch | Team lead |
| RISK-05 | **Native shared inbox not rolled out** in console | Medium | Documented fallback to delegation | Admin |
| RISK-06 | **No archival / no retention rules** in a regulated context | High/Legal | Enable archival; configure rules + holds; never delete users without holds | Compliance |
| RISK-07 | **User/license deletion purges data irreversibly** | High | Place holds before deprovisioning; train admins | Compliance |
| RISK-08 | **New CRM/marketing sender breaks DMARC** | Medium | Fold every sender into SPF/DKIM; re-verify alignment | Integration |
| RISK-09 | **Confidential mode mistaken for real security** | Medium | Document it as UI-level IRM, not E2EE; use CSE where provider-blind is required | Security |
| RISK-10 | **DLP gaps** (1 MB scan, no A/V, no Docs comments) | Medium | Don't treat native DLP as complete; layer additional controls for high-risk data | Security |
| RISK-11 | **OAuth-only broke legacy clients** (since May 2025) | Medium | Migrate clients to OAuth; issue app passwords (require 2SV) | Admin |
| RISK-12 | **No point-in-time restore** (archival ≠ backup) | Medium | Provide a backup/restore capability if restore required | Admin |
| RISK-13 | **Pricing/limits drift** | Low | Re-verify all `[VERIFY]` figures at build time | PM |
| RISK-14 | **SMTP relay abuse** | Medium | Lock relay to known IPs; monitor | Integration |
| RISK-15 | **CSE unsearchable in our archival** | Medium | Accept eDiscovery limitation or restrict CSE to data classes that tolerate it | Compliance |
| RISK-16 | **GPT Compliance Status fails → 5xx rejection** (enforcement live Nov 2025) | High | Keep all-green; monitor weekly; fix auth/hygiene before sending volume | Admin/Deliverability |
| RISK-17 | **Reputation damaged by cold spike / dirty list / unengaged sending** | High | Warming plan; suppression; engagement-based pruning; stream separation | Deliverability |
| RISK-18 | **Spam complaint rate > 0.30%** → mass spam-foldering | High | Easy unsubscribe, opt-in hygiene, Feedback-ID attribution, prune complainers | Deliverability |
| RISK-19 | **Provider dashboards are provider-specific / lagged** → false confidence | Medium | Rely on our DMARC+MTA telemetry; optionally add Microsoft SNDS + Yahoo FBL; don't equate one provider's health with universal placement | Deliverability |
| RISK-20 | **Admin over-whitelisting / inbound gateway disables filtering** (spam/phish delivered) | High | Minimize allowlists; enable Alert Center bad-whitelist alert; test gateways by OU; review Custom-settings disagreement report | Admin |
| RISK-21 | **Quarantine mistaken for retention** (auto-delete at window end) | Medium | Use our archival + complete-capture journaling for inbound retention; document the boundary | Compliance |
| RISK-22 | **Reinventing spam ML from scratch** (wasted effort, more false positives) | Medium | Build on proven engines; reserve custom effort for augmentation (BEC), workflow, logging | Architecture |
| RISK-23 | **Sandbox/pre-delivery latency** disrupts time-sensitive mail | Low/Medium | Roll out by OU; measure delay; exempt where essential | Admin |
| RISK-24 | **Storing spam/quarantine raises privacy/retention exposure** | Medium | Define what is retained, for how long, and who may view (justification-logged); align to policy | Compliance |
| RISK-25 | **Over-broad admin privilege** in the admin module | High | Least-privilege per WAM section; minimize super-admins; break-glass; audit admin actions | Admin |
| RISK-26 | **Cold-start: new IPs/domains have zero reputation** → external mail throttled/deferred/dropped for weeks, no appeal | **Critical** | CAP-REP: clean dedicated IPs, disciplined warming, engagement/hygiene; or relay (F2) to borrow reputation | Deliverability |
| RISK-27 | **"Independence" and "instant external deliverability" conflict** | **Critical/Strategic** | Decide F2 deliberately; recommended: relay-first + warm own IPs in parallel, cut over when proven | Leadership |
| RISK-28 | **Believing SPF/DKIM/DMARC grant "authority to send"** (they prove identity, not trust) | High | CAP-REP framing; treat reputation as the real gate; auth is necessary not sufficient | Architecture |
| RISK-29 | **Dirty/shared IP allocation or noisy neighbor** → pre-listed on Spamhaus PBL, months to delist | High | Procure clean dedicated IPs; verify at allocation; isolate per stream/tenant; monitor | Infra |
| RISK-30 | **Missing/incorrect PTR/FCrDNS or IPv6-only** → rejection (esp. Gmail) | High | CAP-MTA: valid PTR/FCrDNS, dual-stack with IPv4 primary | Infra |
| RISK-31 | **MTA is a 24/7 adversarial operation** (queues, abuse, blocklists, certs) underestimated | High | Staff continuous ops; runbooks; monitoring; consider relay to offload outbound ops | Ops |
| RISK-32 | **Genesis super-admin compromise = total platform compromise** (we are the root of trust) | **Critical** | Harden genesis bootstrap (phishing-resistant 2SV, break-glass, audit); strict least-privilege thereafter | Security |
| RISK-33 | **Rebuilding world-class spam ML / anti-abuse from scratch** underestimated | High | Reuse proven engines (e.g., Rspamd-class) as components; don't claim Gmail-parity day one; iterate | Architecture |
| RISK-34 | **Scale/operational underestimate** — replicating Workspace is a multi-year, multi-team effort | High | Honest roadmap (§1.4); phase delivery; adopt components where building is not differentiating | Leadership |

---

## 9. Open Questions (to resolve at sign-off)

1. **Team size and concurrency?** (Drives architecture: native vs third-party — RISK-04, SYS-NFR-007.)
2. **Channel volume / customer-facing?** (Drives ticketing-grade tooling.)
3. **Regulatory profile** (PII/PHI/PCI, jurisdiction, data residency)? (Drives archival, DLP, CSE, BAA, data regions.)
4. **Existing mail to migrate**, and from where? (Drives §4.8 path.)
5. **Integrations** (CRM, helpdesk, apps/printers)? (Drives SPF/DKIM expansion, relay.)
6. **Mobile criticality?** (Native delegation mobile is rolling out; affects architecture.)
7. **Point-in-time restore required?** (Drives third-party backup — RISK-12.)
8. **Brand/anti-phishing priority** (BIMI/VMC)? (Drives Stage 7.)
9. **Outbound volume & type** (transactional only, or sales/marketing campaigns)? (Drives deliverability tooling depth, dedicated IP, warming — CAP-DEL.)
10. **Inbound retention of spam/quarantine** required for compliance? (Drives archival scope — SYS-INB-005, RISK-21.)
11. **Do we need a specialist anti-BEC layer**, or is our built-in engine sufficient? (Drives CAP-INB augmentation — SYS-INB-008, RISK-22.)
12. **Acceptable inbound scanning latency?** (Drives attachment-sandbox / pre-delivery rollout — SYS-NFR-015.)
13. **Who owns each admin section** (WAM-1…15) and what is the role model? (Drives CAP-WAM — SYS-WAM-001/002.)
14. **Non-Gmail recipient visibility** needed (Outlook/Yahoo)? (Drives SNDS/Yahoo FBL adoption — RISK-19.)

---

## 10. Definition of Done (system/backend)

The backend is **Done** when:
- ✅ All **MUST** acceptance criteria pass and are evidenced (screenshots/log extracts/test mail headers).
- ✅ Authentication: live test mail shows `spf=pass`, `dkim=pass`, `dmarc=pass`; DMARC at the agreed end-state; spam rate < 0.30%.
- ✅ Transport: external inbound and outbound verified; legacy MX gone.
- ✅ Architecture: one primary pattern live; replies send from the team address; "who handled it" trail demonstrable; fallback documented.
- ✅ **Deliverability**: GPT v2 onboarded; **Compliance Status all-green**; spam rate < 0.30% (target < 0.10%); suppression + warming + stream separation in place; blocklist-clean (CAP-DEL).
- ✅ **Inbound**: SPF/DKIM/DMARC/ARC verification active; native filtering intact (allowlists minimized); quarantine + review workflow live; inbound retention decision implemented; dispositions logged (CAP-INB).
- ✅ Security: 2SV enforced; OAuth-only; Safety on; (Enterprise) DLP/CAA/Sandbox tested; CSE decision recorded.
- ✅ Compliance (if applicable): our archival active; retention + holds + eDiscovery dry-run complete.
- ✅ **Admin Module**: operating model documented per WAM section with owners; least-privilege roles; security center + activity rules; alert center + admin alerts + analytics-warehouse export; log search verified; Security health review done (CAP-WAM).
- ✅ Integration: migration validated; every sender authentication-aligned; relay hardened.
- ✅ **Platform independence**: genesis super-admin bootstrapped (we are the root of trust); domain verification uses our token/verifier; no required runtime call to Google/Microsoft to send, receive, authenticate, store, or administer.
- ✅ **Our MTAs**: outbound+inbound delivery working on our infrastructure; valid PTR/FCrDNS; dual-stack IPv4-primary; clean egress IPs; 24/7 ops runbook.
- ✅ **Reputation/deliverability (existential)**: F1/F2 decided and documented; if open, table-stakes auth verified to live Gmail/Outlook/Yahoo seeds; warming plan or relay in place; spam rate < 0.30%; inbox-placement evidenced (not just "accepted").
- ✅ **Forks resolved**: F1 (open/closed), F2 (own-IP/relay), F3 (tenancy), F4 (scale) answered and reflected in the build.
- ✅ **Complete end-user feature set (CAP-MBX)**: all Section A–G and I features implemented and demonstrable (mailbox, system + custom/nested folders, multi-label tagging, full compose suite incl. scheduled/undo send + templates + confidential mode, threading/snooze/star/bulk, search + filters, signatures + vacation responder, contacts + global address list, webmail + IMAP/POP/SMTP + mobile + API); calendar and contacts delivered as their own full capabilities (**CAP-CAL §4.15**, **CAP-CON §4.16** — calendar MAY be phased); every feature admin-configurable.
- ✅ **On-prem product**: installs and runs on org-controlled infrastructure; single-org per deployment; own-domain-only mailboxes; perpetual-license activation (incl. offline); admin-configurable to the org's demands; no required runtime call to any external provider.
- ✅ All `[VERIFY]` figures re-confirmed against current external-ecosystem sources (external-receiver rules, RFCs) at build time.
- ✅ All **High/Blocking** risks in §8 have an accepted mitigation.

---

## 11. Codebase Architecture & Folder Structure

> **Purpose.** A platform this size (16 capabilities, a real-time adversarial mail path, multiple client protocols, two frontends) only stays maintainable if the **code structure mirrors the capability structure**. This section defines a **modular, capability-aligned layout** so each CAP-* has a clear home, an owner, and a contract — and so the on-prem product can be built, tested, and shipped as composable modules rather than a monolith. The structure is **language-agnostic**; where a concrete runtime is implied it is a **recommendation**, marked as such, that plugs into the stack already named in each capability's *Stack* subsection.

### 11.1 Organizing principles
1. **One module per capability (bounded context).** Each CAP-* maps to exactly one service/module, preserving end-to-end traceability from requirement → code → test. A reader can go from `CAP-MTA` (§4.12) to `services/mta/` to `SYS-MTA-001` tests without guessing.
2. **Modular monorepo (recommended default).** A single repository with independently-buildable modules + shared contract packages gives coordinated releases, atomic cross-module changes, and one place for the on-prem artifact — while still allowing a module to be split into its own repo later if a team owns it. *(Polyrepo is acceptable; the boundaries below are identical either way.)*
3. **Hexagonal (ports-and-adapters) inside every module.** A pure **domain core** (business rules, no I/O) is surrounded by **ports** (interfaces) and **adapters** (protocol handlers, persistence, external gateways). This is what makes the spec's hard rules testable in isolation (e.g., "no silent drops," idempotent retries) and lets us swap a component (storage, relay provider) without touching domain logic.
4. **The dependency rule.** Dependencies point **inward**: adapters → application → domain. The **domain depends on nothing**. Modules depend on each other **only through published contracts** (`packages/contracts`) — never by importing another module's internals.
5. **Mail path vs control plane separation.** Latency-critical, high-throughput **mail-path** services (MTA, inbound-security, protocol-access) are isolated from the **control plane** (admin, identity, compliance) so one can scale, fail, and deploy without dragging the other.
6. **Deployable as one product.** Everything an organization installs on-prem is assembled under `deploy/` (orchestration, config templates, genesis bootstrap, offline license activation) — the single-org, own-domain, one-time-license model (§1.1) is realized here.

### 11.2 Top-level layout (modular monorepo)
```
email-platform/
├── README.md                      # what this is, how to build, capability→module index
├── docs/                          # specs (these SRS docs), decisions, runbooks
│   ├── srs/                       # 01-System-Backend, 02-Frontend, this doc
│   ├── adr/                       # Architecture Decision Records (one per significant choice)
│   └── runbooks/                  # ops: MTA, blocklist delisting, cert rotation, abuse, warming
│
├── services/                      # backend services — ONE per capability (bounded context)
│   ├── mta/                       # CAP-MTA  — in/out SMTP, queue, TLS, DKIM sign, bounce/DSN
│   ├── transport-routing/         # CAP-TRN  — routing engine (split/dual/catch-all/footer)
│   ├── auth-email/                # CAP-AUTH — SPF/DKIM/DMARC/MTA-STS/BIMI/ARC publish + verify
│   ├── reputation/                # CAP-REP  — warming, suppression, blocklist mon, relay switch (F2)
│   ├── deliverability/            # CAP-DEL  — telemetry: DMARC ingest, MTA-log analytics, FBL
│   ├── inbound-security/          # CAP-INB  — spam/phish/malware engine, sandbox, quarantine
│   ├── mailbox/                   # CAP-MBX  — mailbox store, folders/labels, compose, search, filters
│   ├── protocol-access/           # CAP-MBX  — IMAP / POP / SMTP-submission / JMAP front-ends
│   ├── shared-mailbox/            # CAP-SMB  — shared-mailbox object, assignment, collision, notes
│   ├── calendar/                  # CAP-CAL  — iCalendar/iTIP/iMIP, CalDAV, free/busy, resources
│   ├── contacts/                  # CAP-CON  — vCard/CardDAV, directory-backed GAL, autocomplete
│   ├── identity-directory/        # CAP-ADM + CAP-FND — users, OUs, roles, SSO/SAML/SCIM, dir-sync,
│   │                              #           domain verification, GENESIS super-admin bootstrap
│   ├── security-access/           # CAP-SEC  — 2SV/passkeys, context-aware access, DLP, S/MIME, CSE
│   ├── compliance-archival/       # CAP-CMP  — archival, retention, holds, eDiscovery, journaling
│   ├── migration/                 # CAP-INT  — mail import / migration
│   ├── admin-control-plane/       # CAP-WAM  — admin API; orchestrates/configures all of the above
│   └── api-gateway/               # CAP-INT  — public API edge: authN/Z, rate-limit, routing
│
├── apps/                          # frontends (specified in Document 2)
│   ├── webmail/                   # end-user UI: CAP-MBX / CAP-CAL / CAP-CON / CAP-SMB surfaces
│   └── admin-console/             # CAP-WAM UI incl. genesis first-run setup (UI-ADM-005)
│
├── packages/                      # shared libraries (the "shared kernel") — depend on nothing app-specific
│   ├── contracts/                 # ⭐ inter-module API/event schemas (OpenAPI/protobuf), DTOs, error codes
│   ├── domain-core/               # shared value objects: EmailAddress, Message, Mailbox, Domain
│   ├── mail-parsing/              # MIME, header, iCalendar, vCard parsing/serialization
│   ├── crypto/                    # TLS helpers, DKIM, S/MIME, CSE key handling
│   ├── authn/                     # token/session/passkey + permission primitives
│   ├── observability/             # structured logging, metrics, tracing (correlation IDs)
│   ├── config/                    # typed config loading + validation (12-factor)
│   └── testkit/                   # fakes, fixtures, seed-account harness, contract-test utilities
│
├── deploy/                        # ⭐ the on-prem product is assembled & shipped from here
│   ├── compose/                   # docker-compose for a single-org install (default target)
│   ├── k8s/                       # optional Helm/manifests for larger deployments
│   ├── config-templates/          # org-tunable settings (sending mode F2, retention, quotas, branding)
│   ├── installer/                 # install + GENESIS bootstrap (first user → super-admin) + upgrade
│   └── licensing/                 # license-key + OFFLINE activation (air-gapped) — WAM-14
│
├── tests/                         # cross-service tests (per-module unit tests live in the module)
│   ├── integration/               # module-to-module via real contracts
│   ├── e2e/                       # full flows: send→receive, invite→RSVP, quarantine→release
│   └── deliverability/            # seed-account inbox-placement & protocol-conformance (SYS-REP/AUTH)
│
└── tools/                         # dev tooling, codegen (contracts→clients), scripts, linters config
```
*(⭐ = the three folders that carry the most architectural weight: `packages/contracts` is the only sanctioned way modules talk; `deploy/` is the product; `services/` is the capability map.)*

### 11.3 Folder → capability → ownership map (traceability)
| Module (path) | Capability | Owns (primary requirement IDs) |
|---|---|---|
| `services/mta` | CAP-MTA (§4.12) | SYS-MTA-001…007 |
| `services/transport-routing` | CAP-TRN (§4.2) | SYS-TRN-001…004 |
| `services/auth-email` | CAP-AUTH (§4.3) | SYS-AUTH-001…007 |
| `services/reputation` | CAP-REP (§4.13) | SYS-REP-001…008 |
| `services/deliverability` | CAP-DEL (§4.9) | SYS-DEL-001…008 |
| `services/inbound-security` | CAP-INB (§4.10) | SYS-INB-001…009 |
| `services/mailbox` + `services/protocol-access` | CAP-MBX (§4.14) | SYS-MBX-001…009 |
| `services/shared-mailbox` | CAP-SMB (§4.4) | SYS-SMB-001…006 |
| `services/calendar` | CAP-CAL (§4.15) | SYS-CAL-001…009 |
| `services/contacts` | CAP-CON (§4.16) | SYS-CON-001…008 |
| `services/identity-directory` | CAP-ADM (§4.7) + CAP-FND (§4.1) | SYS-ADM-001…005, SYS-FND-001…003 |
| `services/security-access` | CAP-SEC (§4.5) | SYS-SEC-001…007 |
| `services/compliance-archival` | CAP-CMP (§4.6) | SYS-CMP-001…006 |
| `services/migration` + `services/api-gateway` | CAP-INT (§4.8) | SYS-INT-001…004 |
| `services/admin-control-plane` | CAP-WAM (§4.11) | SYS-WAM-001…007 |
| `apps/webmail` + `apps/admin-console` | Document 2 | UI-* |

### 11.4 Internal structure of a module (hexagonal — identical shape for every service)
```
services/mailbox/
├── README.md                 # which CAP-* it implements, its contracts, its owner
├── src/
│   ├── domain/               # entities, value objects, domain services — PURE, no I/O, no framework
│   │                         #   e.g. Mailbox, Folder, Label, Message rules; "no silent drop" invariant
│   ├── application/          # use cases (orchestrate domain): FileMessage, MoveToFolder, Search…
│   ├── ports/
│   │   ├── inbound/          # interfaces the outside calls (use-case APIs)
│   │   └── outbound/         # interfaces the module needs (StoragePort, IndexPort, MtaClientPort…)
│   ├── adapters/
│   │   ├── inbound/          # HTTP/gRPC handlers, IMAP/JMAP protocol handlers, event consumers
│   │   └── outbound/         # DB repo impls, search-index impl, MTA client, cache — implement ports
│   ├── config/              # module config schema
│   └── main.*               # composition root: wire adapters→ports (Dependency Injection)
└── tests/
    ├── unit/                # domain + application, using fakes for ports (fast, no I/O)
    └── integration/         # adapters against real DB/queue
```
**Why this shape:** the domain core is testable without a database or network; swapping Postgres for another store, or direct-send for a relay, means writing a new **outbound adapter** that satisfies the same **port** — zero change to business rules (this is the OCP/DIP payoff, §12.2).

### 11.5 How modules communicate
- **Asynchronous events (default for the mail path).** Mail is inherently event-driven (a message arrives → validate → filter → file → index → notify). Modules publish/consume **events over a message bus/queue** defined in `packages/contracts`. This decouples services, absorbs spikes, and gives natural **retry + dead-letter** behavior (idempotency required — §12.6). Example chain: `mta` emits `InboundMessageReceived` → `inbound-security` consumes, emits `MessageClassified` → `mailbox` consumes and files it.
- **Synchronous APIs (for queries/commands needing an answer).** Read/admin operations use versioned HTTP/gRPC APIs (also in `contracts`). The `admin-control-plane` and `api-gateway` are the main synchronous front doors.
- **No shared database.** Each service owns its data and schema; cross-service data is obtained via API/events, never by reaching into another service's tables. (Prevents the hidden coupling that makes monoliths unmaintainable.)
- **`packages/contracts` is the boundary.** If two modules need to interact, the interaction is a typed, versioned contract there — reviewed like an API. Breaking a contract is a breaking change with a migration path.

### 11.6 On-prem deployment & configuration (the product)
- `deploy/compose/` is the **default single-org install**: each service as a container, plus the datastores, queue, and the two frontends, brought up with one command.
- `deploy/installer/` runs first-run **genesis bootstrap** — no default credentials; the first administrator is created interactively and becomes the **root of trust** (§2.3, RISK-32), then `WAM-14` license/offline activation.
- `deploy/config-templates/` exposes the **org-tunable** knobs the spec promises ("configured as the organisation demands"): **sending mode (direct vs relay/smart-host — F2)**, retention windows, quotas, allow/block policy, branding, feature toggles per OU.
- Air-gapped installs are supported: `deploy/licensing/` handles **offline activation**, and the build produces **versioned, signed release artifacts** (container images + manifest) so an upgrade is a controlled, verifiable swap.

### 11.7 Acceptance criteria
- `SYS-ARCH-001` (MUST) Each capability maps to **exactly one** module under `services/` (or a named pair, per §11.3), with a `README` stating the CAP-* it implements and its contracts.
- `SYS-ARCH-002` (MUST) Modules interact **only** via `packages/contracts` (versioned API/event schemas); no module imports another module's internal code, and **no shared database** exists.
- `SYS-ARCH-003` (MUST) Every module follows the **hexagonal layout** (domain/application/ports/adapters) with the **domain core free of I/O and framework dependencies**; verified by dependency-direction linting.
- `SYS-ARCH-004` (MUST) The full on-prem product builds and starts from `deploy/` for a **single organization** (genesis bootstrap + offline license), with all org-tunable settings (incl. F2 sending mode) in `config-templates/`.
- `SYS-ARCH-005` (SHOULD) Mail-path services are deployable/scalable **independently** of the control plane.
- `SYS-ARCH-006` (MUST) Releases are **versioned, signed artifacts**; upgrades are reproducible and reversible.

---

## 12. Engineering Practices & Coding Standards

> **Purpose.** Defines *how* code is written so the modular structure (§11) stays clean as the platform grows. The throughline is **SOLID + Domain-Driven Design + Hexagonal Architecture**, hardened with the disciplines a mail system specifically demands (security-by-design, idempotent retries, no silent failures). These are **normative engineering requirements**, testable via the `SYS-ENG-*` criteria.

### 12.1 Architectural approach
- **Domain-Driven Design (DDD).** Each capability is a **bounded context** with its own ubiquitous language (a "Message" in `inbound-security` is classified mail; in `compliance-archival` it's a retained record — different models, deliberately). Contexts integrate via explicit contracts (§11.5), not shared models.
- **Hexagonal / Clean Architecture.** Business rules live in the domain core; everything external (DB, SMTP, HTTP, queues) is an adapter behind a port. **The dependency rule (§11.1) is the law:** nothing in `domain/` may import a framework, driver, or another module.
- **Composition root + Dependency Injection.** Wiring happens once, in each module's `main`. Dependencies are passed in (constructor injection), never reached for globally — which is what makes everything unit-testable with fakes.

### 12.2 SOLID — applied to this platform
| Principle | Rule | Concrete application here |
|---|---|---|
| **S — Single Responsibility** | One reason to change per unit | The **DKIM signer** only signs; key generation/rotation lives in `crypto`/key store, queuing lives in the MTA. A "MailboxService" that also rendered HTML and enforced retention would violate this — split it. |
| **O — Open/Closed** | Open to extension, closed to modification | The **inbound filter pipeline** adds stages (Rspamd-class, custom rules, BEC) via a `FilterStage` interface — new detection without editing the pipeline. **Sending mode (F2)** is a strategy behind `SenderPort`: adding a relay provider adds an adapter, it doesn't modify the MTA core. |
| **L — Liskov Substitution** | Subtypes must be drop-in | Every `SenderPort` impl (`DirectMtaSender`, `RelaySender`, `SmartHostSender`) honors the same contract (accepts a signed message, returns accepted/deferred/bounced) so callers can't tell them apart. A subtype that silently dropped on failure would break the contract — and the "no silent drops" invariant. |
| **I — Interface Segregation** | Many small interfaces > one fat one | Split `MailboxReaderPort` / `MailboxWriterPort`: the archival service needs **read-only**, IMAP needs read+limited-write, webmail needs full write. No consumer depends on methods it doesn't use. |
| **D — Dependency Inversion** | Depend on abstractions | `mailbox` application depends on `StoragePort`, not on Postgres; the Postgres adapter implements the port. Storage, search index, and MTA client are all swappable and **fakeable in tests** — this is what lets §12.7's unit tests run with no I/O. |

### 12.3 Supporting principles
- **Separation of Concerns** — transport ≠ storage ≠ presentation ≠ policy; each in its module/layer.
- **DRY** — shared logic (MIME parsing, address normalization, auth-result evaluation) lives in `packages/`, not copy-pasted across services.
- **KISS / YAGNI** — build the capability as specified; don't add speculative generality. (The spec's "build vs adopt" forks already mark where *not* to over-build.)
- **Composition over inheritance**; **Law of Demeter** (talk to immediate collaborators, not their internals); **Fail fast** (validate at boundaries, reject early).
- **Immutability & pure functions** in the domain wherever practical — easier to reason about and test, and safer under concurrency (the mail path is highly concurrent).

### 12.4 Module boundaries & contracts
- All cross-module interaction is a **versioned contract** in `packages/contracts` (OpenAPI for sync, a schema like protobuf/JSON-Schema for events), reviewed like a public API.
- **Backward compatibility:** additive changes are safe; breaking changes require a new version + migration window. **Contract tests** (consumer-driven) run in CI so a producer can't break a consumer unknowingly.
- **No leaking internals:** a module exposes only its contracts; its domain types never cross the boundary (map to DTOs).

### 12.5 Security-by-design (mail is adversarial — non-negotiable)
- **Treat all message content as untrusted data, never as commands.** Parse defensively; guard against header injection, SMTP-command injection, MIME bombs, and path traversal in attachment handling.
- **Output encoding in webmail** to prevent stored XSS from hostile HTML mail (sanitize/CSP); render remote content with user consent.
- **Least privilege everywhere** — service identities, DB grants, admin roles (ties CAP-SEC/CAP-WAM); the genesis super-admin is the only root of trust and is hardened (RISK-32).
- **Secrets never in code or images** — DKIM private keys, license keys, relay credentials live in a secrets store/vault; injected at runtime; rotated.
- **Encryption in transit and at rest** by default; CSE/E2E path keeps keys off the server where the data class requires it.
- **Defense in depth + input validation at every boundary**; dependency and secret scanning in CI (§12.10); minimal dependencies to shrink attack surface.

### 12.6 Error handling, resilience & idempotency
- **No silent failures** — this is a spec-level invariant (Definition of Success #3). Every dropped/deferred/rejected message produces a typed outcome, a log with a correlation ID, and (where applicable) a DSN/quarantine entry. Swallowing exceptions is prohibited.
- **Idempotency is mandatory on the mail path.** Retries (queue redelivery, relay retries) must not double-send or double-file; use message IDs/idempotency keys and dedupe. (Directly supports SYS-MTA-001 retry/DSN behavior.)
- **Retries with exponential backoff + jitter**; **dead-letter queues** for poison messages; **circuit breakers/timeouts** around external relays and threat-intel lookups so a slow dependency can't stall the queue.
- **Graceful degradation** — if the sandbox or an optional external signal is down, mail still flows under a defined policy (don't fail-open on security, don't fail-closed on availability without a rule).

### 12.7 Testing strategy (every acceptance criterion is a test target)
- **Test pyramid:** many fast **unit** tests (domain/application with fakes), fewer **integration** tests (adapters against real DB/queue), few **e2e** tests (`tests/e2e`: send→receive, invite→RSVP, quarantine→release, genesis bootstrap).
- **Traceability:** each `SYS-*` acceptance criterion maps to at least one automated test; the suite is the executable form of §4's criteria.
- **Specialist suites:** `tests/deliverability` runs **seed-account inbox-placement and protocol-conformance** checks (SYS-AUTH/REP/MTA); **contract tests** guard module boundaries; **security tests** (injection, XSS, authz) run in CI.
- **TDD encouraged** for domain rules; **coverage gate** on the domain/application layers (e.g., a defined minimum), with the understanding that coverage is a floor, not the goal.

### 12.8 Observability
- **Structured logging** with a **correlation/message ID** threaded across services so one message's journey is reconstructable (this *is* the backend of CAP-WAM's log search / message tracing).
- **Metrics** for the signals the spec already cares about: queue depth, delivery/deferral/bounce rates, spam-complaint rate, classification latency, sandbox delay (feeds CAP-DEL/CAP-REP and the NFRs).
- **Distributed tracing** across the async chain; **audit logging** for admin and security-sensitive actions (CAP-WAM), tamper-evident.

### 12.9 Configuration & secrets
- **12-factor config**: environment/config files validated at startup (`packages/config`); fail fast on bad config. No environment-specific values hardcoded.
- **Org-tunable settings** surface through `deploy/config-templates/` (sending mode F2, retention, quotas, branding) — the "configured as the organisation demands" requirement realized as validated config, not code edits.
- **Secrets** via a vault/secret store; never logged; rotated; least-privilege access.

### 12.10 Version control, review & CI/CD
- **Trunk-based or short-lived feature branches**; **conventional commits**; **branch protection** on main (no direct pushes).
- **Code review required** — ≥1 reviewer; **security-sensitive paths** (auth, crypto, MTA, admin) require ≥2 and a review checklist.
- **CI pipeline (every PR):** format → lint → typecheck → **dependency-direction check** (enforces §11.1) → unit → integration → **SAST + dependency + secret scan** → build → contract tests → e2e (on merge).
- **CD / on-prem release:** produce **versioned, signed container images + a deployment manifest**; publish an **offline-installable bundle** (§11.6). Releases are reproducible; upgrades are reversible.

### 12.11 Code quality gates & documentation
- **Automated gates:** formatter + linter + static analysis must pass; complexity/size limits flagged in review; public APIs documented.
- **Architecture Decision Records (`docs/adr/`):** every significant choice (e.g., monorepo vs polyrepo, message-bus choice, F2 default per deployment, storage engine) is captured as a short ADR — context, decision, consequences — so future maintainers understand *why*.
- **Module READMEs** state the CAP-* implemented, the contracts exposed/consumed, and the owner. **API contracts** are the source of truth, kept in `packages/contracts` and code-generated into clients.

### 12.12 Acceptance criteria
- `SYS-ENG-001` (MUST) Modules follow **DDD bounded contexts + hexagonal layering**; the **dependency-direction rule** is enforced automatically in CI (build fails on violation).
- `SYS-ENG-002` (MUST) **SOLID** is demonstrably applied at module boundaries — at minimum, `SenderPort` (F2 direct/relay), the inbound `FilterStage` pipeline, and `Storage`/`Index` ports are interface-based and have **fake implementations** used in unit tests.
- `SYS-ENG-003` (MUST) **No silent failures** and **idempotent** mail-path processing (retries never double-send/double-file); verified by tests injecting redelivery and failure.
- `SYS-ENG-004` (MUST) **Security-by-design** controls present: input validation/sanitization at boundaries, webmail output encoding/CSP, secrets in a vault (not code/images), least-privilege identities; SAST + dependency + secret scanning gate the pipeline.
- `SYS-ENG-005` (MUST) Each `SYS-*` acceptance criterion maps to ≥1 automated test; CI runs unit/integration/e2e + contract tests + the deliverability/conformance suite.
- `SYS-ENG-006` (MUST) **Structured logging with correlation IDs**, metrics, and audit logging are implemented (the backend of CAP-WAM tracing).
- `SYS-ENG-007` (MUST) **Code review + branch protection + CI gates** enforced; security-sensitive paths require a second reviewer.
- `SYS-ENG-008` (SHOULD) **ADRs** exist for each significant architectural decision; every module has a README naming its CAP-* and contracts.

---

## 13. Source Notes

Figures and behaviors here were informed by **parity-target references** (how mature providers behave) and reputable technical sources gathered during research — used to specify capabilities **we build ourselves**, not as runtime dependencies. Sources include: Google Workspace pricing and plan pages; Gmail sending-limits documentation; the MX/SPF/DKIM/DMARC/MTA-STS/BIMI setup guides in Google Workspace Admin Help; the "Create a shared inbox" Admin Help page; Google's email-sender (bulk) guidelines; and third-party references for shared-inbox tooling and pricing (e.g., Hiver).

For the deliverability, inbound-security, and admin-module capabilities (§4.9–4.11) added in v1.1, sources include: Google **Postmaster Tools** documentation and the 2025 v1-retirement/v2-enforcement coverage (Postmaster Tools dashboards Help, Twilio/Iterable/Mailtrap/Allegrow/Suped analyses); industry deliverability benchmark and best-practice sources (Validity, Litmus, Mailchimp, Mailgun, MailerLite); Google Workspace Admin Help on **email quarantine / Moderation Tool**, **enhanced pre-delivery message scanning**, **Security Sandbox**, **advanced phishing & malware protection**, **spoofing & authentication**, **content compliance / objectionable content**, **restrict delivery**, and **inbound gateway**; Google's security white-paper figures on threat-blocking (>99.9%) and attachment scanning; the **security center / investigation tool / security dashboard / reporting** Help pages; and peer-reviewed/industry material on spam-detection technique (Bayesian/Naïve-Bayes, deep learning, behavioral/BEC) for the "how it's done now" framing. **All pricing, limits, tier-gating, the phased availability of the native shared inbox, the Postmaster Tools v2 enforcement behavior, and quarantine retention windows are time-sensitive (`[VERIFY]`) and must be re-validated at implementation.** Detailed inline citations are retained in the companion research artifacts that seeded this specification.

---

*End of Document 1 (System & Backend Requirements). Continue to Document 2 — Frontend UI/UX & Accessibility Requirements.*
