# tasks (CAP-TSK)

Per-user to-do list for the Workspace-class Email Platform.

A small task module: create, toggle, edit and delete personal tasks, persisted durably.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-TSK |
| Acceptance criteria | SYS-TSK-001 |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure domain core (no I/O, no framework imports).
- `src/application` — use-case orchestration over outbound ports.
- `src/ports` — outbound port interfaces (`TaskRepo`, `Clock`, `IdGenerator`).
- `src/adapters` — concrete adapters; an in-memory fake backs the unit tests, a durable
  mtime-aware JSON store (`FileTaskRepo`) backs production (SYS-ENG-002).

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/tasks test:unit
```
