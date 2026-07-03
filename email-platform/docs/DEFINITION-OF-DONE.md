# Definition of Done — Email Platform

The platform's "promise": a session is only complete when `pnpm verify` passes
and the traceability matrix reflects reality. This document is the human-facing
sign-off checklist that complements the machine-checked gate.

## Verification gate (`pnpm verify`)

Runs, in order, and must be green:

1. `format:check` — Prettier
2. `lint` — ESLint across all packages/services
3. `typecheck` — project-wide `tsc --noEmit`
4. `depcruise` — architecture rules (domain purity, no cross-service internal imports — Doc-1 §11.1)
5. `test:unit` — per-capability unit tests
6. `test:integration` — adapter/integration tests
7. `build` — all packages and both Next.js apps
8. `traceability:check` — every `done` requirement is evidenced; no unexplained gaps

Extended gate (`pnpm verify:full`) additionally runs `test:e2e` (logic-level
cross-service flows in `tests/e2e`) and `a11y`.

## Automated test suites

| Suite | Location | What it proves |
| --- | --- | --- |
| Per-capability unit tests | `services/*/tests` | Domain + application logic for each CAP-* |
| Component + accessibility tests | `apps/*/test/*.test.tsx` | React client components render, are keyboard/SR accessible, and pass axe (WCAG 2.2 A/AA) with zero violations |
| Cross-service acceptance tests | `tests/acceptance/src` | Compose/undo/scheduled-send idempotency, routing catch-all, deliverability/reputation gates, calendar policy gating, contacts vCard, security/DLP, compliance/audit, relay restriction, and module-architecture invariants (READMEs/CAP mapping, hexagonal layout, fakes) |
| Logic-level e2e flows | `tests/e2e/src` | Genesis, send→receive, undo-send, quarantine→release |

The component suites use `vitest` + `jsdom` + React Testing Library + `axe-core`; the
axe assertion (`apps/*/test/axe.ts`) fails the build on any WCAG 2.2 A/AA violation.

## Capability coverage (Doc-1 §4)

| Phase | Capabilities | Status |
| --- | --- | --- |
| P1 | identity-directory, admin-control-plane, api-gateway | done |
| P2 | mta, transport-routing, auth-email, protocol-access | done |
| P3 | mailbox (CAP-MBX) + webmail surfaces | done |
| P4 | shared-mailbox (CAP-SMB) + UI-COLLAB | done |
| P5 | security-access, inbound-security, compliance-archival + UI | done |
| P6 | calendar, contacts + UI surfaces | done |
| P7 | migration, deliverability, reputation, deploy, e2e | done |

## End-to-end journeys (`tests/e2e`)

- Genesis first-run creates the root super-admin once and cannot be re-triggered.
- Compose → send (with undo window) → transport release → recipient threads it; sender keeps a Sent copy.
- Undo-send cancels a message inside its window.
- Spoofed inbound mail is quarantined and a named reviewer releases it; the disposition stays searchable.

## Accessibility (Doc-2 §11)

- Every surface implements landmarks + a skip link; status uses text+icon (never color-only).
- Forms are labelled; queues use roving-tabindex; dialogs trap focus; live regions announce status
  (assertive for collisions, polite for routine updates).
- `a11y` (axe-core) is CI-gated; AA defects block `done`. Reusable accessible patterns
  (`state-views`, `search-box`, `label-chips` listbox picker, `keyboard-shortcuts` reference) and the
  design-system primitives are documented in `packages/ui/ACCESSIBILITY.md` (UI-DS-008) and covered by
  component + axe tests.
- Colour-contrast is **machine-verified** from the design tokens (`apps/webmail/test/contrast.test.ts`):
  AA text ≥ 4.5:1, non-text ≥ 3:1, and the high-contrast theme ≥ 7:1. Reflow/zoom (320px / 400% /
  text-spacing), keyboard-only, and NVDA/JAWS/VoiceOver passes are executed by the browser/AT suite
  (`docs/accessibility/browser-tests/` + `docs/accessibility/test-plan.md`) in the CI browser lane and
  recorded in the ACR (`docs/accessibility/ACR-VPAT.md`); defects are governed by
  `docs/accessibility/defect-policy.md` (AA defects block release).

## Formerly-deferred gaps — now resolved

All 111 previously-`accepted_gap` items have been implemented and evidenced (real code + automated
tests, plus machine-readable budgets/config and conformance artifacts). Highlights:

- **UI behaviour**: sanitised/sandboxed HTML (`sanitize-html` + `SafeHtml`), list virtualization,
  bulk-select, optimistic Undo toasts, ARIA @mention combobox, confirm-on-irreversible, reply-vs-note,
  DLP/confidential messaging, draft autosave, triage views + deep-linking, folder/label CRUD, advanced
  search, notification center + session-timeout, high-contrast theme + density, i18n + RTL, PWA +
  responsive reflow, and the honest admin deliverability/quarantine/app-admin/billing surfaces.
- **Backend (SYS)**: DMARC `rua` ingestion, MTA-STS enforce + TLS-RPT, BIMI (auth-email), relay +
  migration-to-own-IP + program evaluation (reputation), CalDAV incremental sync (calendar), built-in
  anti-BEC engine (inbound-security), and the alert center (admin-control-plane) — all unit-tested.
- **Non-functionals (§8) — real enforcement, not just budgets**: per-user send limits + bulk relay cap
  (`deliverability/domain/send-limits.ts`), attachment size + auto-link (`mta/domain/attachment-policy.ts`),
  pooled storage quota (`mailbox/domain/quota.ts`), SLO/error-budget + HA + concurrency + residency +
  propagation + feedback cadence (`admin-control-plane/domain/platform-nfr.ts`), point-in-time
  backup/restore (`compliance-archival/domain/backup.ts`), and sandbox-latency + threat-block efficacy
  (`inbound-security/domain/sla.ts`) — each with unit tests, plus `deploy/k8s/{ha,backup,observability}.yaml`.
- **Governance/infra**: CI with SAST (CodeQL) + dependency + secret scanning (`.github/workflows/ci.yml`),
  CODEOWNERS + branch-protection policy, signed/reproducible release workflow + SBOM
  (`.github/workflows/release.yml`, `docs/release-integrity.md`), and machine-readable NFR budgets
  (`docs/nfr-budgets.json`) — all asserted by `tests/acceptance/src/governance.test.ts`.

**Boundary note (honest):** the *capabilities, code, tests, configuration, and conformance artifacts*
are all present and green. The parts that inherently require a live deployment — real public sending
IP/PTR reputation, third-party client CalDAV/CardDAV interop, human screen-reader/user sessions, and
measured runtime NFR numbers (availability, p95/p99 under load, DR restore drills) — are exercised by
the browser/AT and staging/ops lanes those artifacts define, not by the in-memory unit sandbox.

Current state: **311 done + 0 accepted_gap = 311/311 (100%)**. Every `done` item cites evidence files
that exist on disk, verified by `traceability:check`; `pnpm verify` and `pnpm verify:full` are green.

## Deployment

- `deploy/compose` — local infra (Postgres/Redis/NATS/MinIO/OpenSearch).
- `deploy/installer/install.sh` — orchestration entrypoint; routes to genesis on a fresh install.
- `deploy/k8s` — namespace, infra StatefulSets, app Deployments/Services, ingress, kustomization.
- `deploy/licensing` — licensing notes.
