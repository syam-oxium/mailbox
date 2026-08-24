# Email Platform — Workspace-class, self-hostable

A standalone, single-organization email platform (our own Gmail/Workspace-class service) plus a
first-class shared/team-mailbox application. Built as a capability-aligned modular monorepo per
**Document 1 (System & Backend Requirements)** with a fully accessible frontend per **Document 2
(Frontend UI/UX & Accessibility)**, using the **grovia-ui** design system.

> Scale note (Doc-1 §1.4): real external deliverability, production spam ML, and live mail daemons
> are years of work. This repo implements **real domain logic + contracts for every capability**,
> with infrastructure and external transport **stubbed behind ports** and recorded as accepted gaps
> where a MUST cannot be physically met here (see `docs/adr/0003`).

## Layout (Doc-1 §11.2)

```
services/      one module per capability (hexagonal: domain/application/ports/adapters)
apps/          webmail + admin-console (Next.js, consume grovia-ui), desktop (Electron shell), mobile (Flutter)
packages/      shared kernel: contracts, domain-core, mail-parsing, crypto, authn, observability, config, testkit
deploy/        the on-prem product: compose infra, installer (genesis bootstrap), licensing
tests/         cross-service integration, e2e, deliverability/conformance
tools/         the "promise" — traceability matrix generator + checker
docs/          srs pointers, ADRs, runbooks, traceability matrix
```

## The "promise" — session-end verification gate

Every `SYS-*` and `UI-*` requirement is tracked in `docs/traceability/matrix.yaml`. A requirement may
only be `done` if it lists **evidence** files that exist. The gate runs in `pnpm verify`:

```bash
pnpm verify        # format → lint → typecheck → depcruise → unit → integration → build → traceability
pnpm verify:full   # + e2e + a11y (requires app builds)
```

`pnpm verify` MUST pass before a session is considered complete — failures are reported, never hidden
(Doc-1 §12.6).

## Quick start

```bash
corepack enable
pnpm install
docker compose -f deploy/compose/docker-compose.yml up -d   # infra (optional for unit work)
pnpm verify
```

## Build sequence

Phases follow Doc-1 §6 (CAP-SEQ): foundation → identity/admin → transport → mailbox → shared mailbox
→ security/inbound/compliance → calendar/contacts → migration/deploy/hardening.
