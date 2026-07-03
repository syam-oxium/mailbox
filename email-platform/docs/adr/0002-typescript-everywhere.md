# ADR 0002 — TypeScript end-to-end

## Status

Accepted.

## Context

The spec is language-agnostic (Doc-1 §11). The frontend (Doc-2) is React/Next via the grovia-ui
design system. We need shared contracts between services and the frontends.

## Decision

Use TypeScript for every workspace — shared packages, backend services (Fastify HTTP adapters,
node runtime), and the Next.js apps. `packages/contracts` holds Zod schemas that are the single
source of truth for inter-module and API DTOs, consumable by both services and apps.

## Consequences

- One toolchain (tsc, vitest, eslint, prettier), one dependency graph, shared types across the wire.
- Hexagonal purity is enforced by lint rules; the domain layer imports only zod + domain-core.
- Real production-grade MTA/IMAP daemons may later warrant native components behind ports; the
  port/adapter boundary keeps that swap local (LSP/DIP, Doc-1 §12.2).
