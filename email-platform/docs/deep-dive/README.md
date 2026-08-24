# Deep-Dive Documentation — email-platform

Authoritative, line-by-line reference docs for the whole platform, produced from a full read of the
codebase (~107k lines of TS/TSX, the two SRS documents, ADRs, runbooks, and the deploy layer) on
2026-08-04, with every claim verified against source. **Read the matching doc here before
exploring source** — each cites `file:line` so you can jump straight to the code.

Every service doc follows one template:
**1** source map (every file, line-by-line) · **2** domain model · **3** application logic ·
**4** ports & adapters · **5** persistence ("DB") schema · **6** UI flow · **7** tests & invariants ·
**8** risks/gaps. Bugs fixed after the initial write are marked `✅ FIXED (2026-08-04):` in §8.

## Start here (cross-cutting maps)

| Doc | What it is |
|---|---|
| [data-stores.md](data-stores.md) | **The "database" reference.** There is NO database — durable state = file-backed JSON stores on the `/data` appdata volume. Full directory tree, per-file record schemas with example JSON, `JsonKeyedStore` semantics (atomic 0600 + writeChain + mtime reload + fail-loud), admin-writer→webmail-reader coupling, id-strategy rules, the dead `infra` profile, swap seams. |
| [ui-flows.md](ui-flows.md) | **Every end-to-end flow**, route → component → action/API → service → store write → realtime/revalidate, with sequence diagrams: login/genesis, receive mail, compose/send/undo, scheduled-send release, chat SSE + unread, attachment tokens, huddle ticket→WS→P2P/SFU, calendar invites + reminder pump, `/calendar` chat mention, tasks board, documents author→e-stamp→sign→seal, admin domain verification, quarantine review. |
| [packages.md](packages.md) | The 9 shared packages — domain-core, contracts, crypto, authn, config, mail-parsing, observability, testkit, and the `ui` design system (incl. the `sanitizeEmailHtml` security invariants). |

## Apps

| Doc | Scope |
|---|---|
| [app-webmail.md](app-webmail.md) | The main Next.js app: `lib/platform.ts` composition root, all API routes/server actions, auth, key UI flows, cross-boundary invariants (bundle-split secrets, globalThis state, hydration determinism). |
| [app-admin-console.md](app-admin-console.md) | Admin console: genesis, users, organisations, domain verification + DNS grading, policy, quarantine, shared on-disk coupling with webmail. |
| [app-mobile.md](app-mobile.md) | Flutter "Grovia Mail": Riverpod DI, mock-vs-HTTP repositories, the api-gateway contract. |
| [app-desktop.md](app-desktop.md) | Threadbox desktop (Windows + macOS): the Electron shell around the deployed webmail — navigation allow-list, preload bridge, OS badge, `mailto:`/`threadbox://` deep links, screen-share picker, packaging. |

## Services (one doc per capability module)

**Core mail flow:** [mailbox.md](mailbox.md) · [mta.md](mta.md) · [transport-routing.md](transport-routing.md) · [protocol-access.md](protocol-access.md)
**Sender auth & deliverability:** [auth-email.md](auth-email.md) · [deliverability.md](deliverability.md) · [reputation.md](reputation.md)
**Inbound & compliance:** [inbound-security.md](inbound-security.md) · [security-access.md](security-access.md) · [compliance-archival.md](compliance-archival.md)
**Identity & administration:** [identity-directory.md](identity-directory.md) · [admin-control-plane.md](admin-control-plane.md) · [migration.md](migration.md) · [api-gateway.md](api-gateway.md)
**Mailboxes & contacts:** [shared-mailbox.md](shared-mailbox.md) · [external-mailbox.md](external-mailbox.md) · [contacts.md](contacts.md)
**Chat & huddles:** [chat.md](chat.md) · [huddle.md](huddle.md) · [huddle-sfu.md](huddle-sfu.md)
**Calendar & tasks:** [calendar.md](calendar.md) · [tasks.md](tasks.md)
**Documents suite:** [documents.md](documents.md) · [doc-authoring.md](doc-authoring.md) · [e-stamping.md](e-stamping.md)
**Files & storage:** [drive.md](drive.md)

## Fixes landed from this audit (2026-08-04)

1. Outbox cc/bcc drop — `OutboxEntry` now carries cc/bcc; `processOutbox` delivers them.
2. `SequentialIds` over durable `FileTaskRepo` → `RandomIds` wired (+ regression test).
3. `SequentialIds` over durable `FileCalendarRepo` → new calendar `RandomIds` (+ regression test).
4. `FileMailboxRepo` read-error swallowing → fails loud (corrupt file can no longer be overwritten with an empty mailbox).
5. `processOutbox` had no production caller → the webmail 60s pump now releases due scheduled/held sends.
6. Admin quarantine release/deny always threw (userId-vs-email roster) → dynamic `rosterProvider` from the live directory; actions pass `actor.email`.
7. Work `updateLabel` now enforces the same per-project uniqueness as `createLabel`.

**Notable still-open items** (see each doc's §8): quarantined mail content is never retained and the
daemon/admin quarantine stores are disjoint in-memory (release cannot re-deliver); the inbound
daemon stubs auth as all-pass (v1); BEC engine and `AuthVerifier` are built but unwired; DMARC
`pct`/`sp` parsed but not applied; POP3 DELE non-durable; catch-all routing unwired; huddle store-dir
alignment in progress in a separate workstream.

## Maintenance

When you change a service, update its doc's affected sections (at minimum §8 risks and §5 store
schema if the persisted shape changed). These docs are the map, `docs/traceability/matrix.yaml`
remains the requirement-level source of truth.
