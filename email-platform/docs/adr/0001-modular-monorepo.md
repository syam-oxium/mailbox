# ADR 0001 — Modular monorepo, capability-aligned

## Status

Accepted.

## Context

Doc-1 §11 mandates a structure where code mirrors the capability structure: one module per
capability (bounded context), hexagonal inside each module, modules talking only through published
contracts, and the whole product assembled from `deploy/`.

## Decision

Use a single pnpm-workspace monorepo with Turborepo task orchestration. Layout mirrors Doc-1 §11.2
exactly: `services/*` (one per capability), `apps/*` (webmail + admin-console), `packages/*` (shared
kernel), `deploy/`, `tests/`, `tools/`, `docs/`.

## Consequences

- Coordinated releases and atomic cross-module changes; one place for the on-prem artifact.
- The dependency-direction rule is enforced automatically by dependency-cruiser
  (`.dependency-cruiser.cjs`), satisfying SYS-ARCH-002/003 and SYS-ENG-001.
- A module can be extracted to its own repo later without changing its boundaries.
