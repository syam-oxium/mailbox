# transport-routing (CAP-TRN)

Implements **CAP-TRN** (§4.2) of the Workspace-class Email Platform.

Recipient routing, split/dual delivery, and catch-all / reject policy.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-TRN |
| Spec section | §4.2 |
| Acceptance criteria | SYS-TRN-001…004 |

Requirement → code → test traceability is tracked in `docs/traceability/matrix.yaml`.

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure domain core (no I/O, no framework imports).
- `src/application` — use-case orchestration over outbound ports.
- `src/ports` — inbound/outbound port interfaces (e.g. `Storage`, `Index`, `SenderPort`, `Clock`).
- `src/adapters` — concrete adapters; in-memory fakes back the unit tests (SYS-ENG-002).

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/transport-routing test:unit
```
