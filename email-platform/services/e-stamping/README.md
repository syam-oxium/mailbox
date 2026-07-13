# e-stamping (CAP-EST)

India e-stamping for the Workspace-class Email Platform's document pipeline.

Acquire an e-stamp for an instrument (contract, agreement, deed, …) with stamp duty
suggested from Indian Stamp Act slab tables, or register an e-stamp certificate PDF the
user already holds. The stamp's snapshot travels with the authored document
(`doc-authoring`, CAP-DAU): the rendered PDF opens with the e-stamp certificate page and
then flows into the e-sign pipeline (`documents`, CAP-DOC). The webmail app composes the
services — this module never imports another module's internals.

Provider integration follows the reference architecture's REST contract (OAuth 2.0
client-credentials, acquire, status polling): `HttpEStampGateway` is live only when
`ESTAMP_API_URL` + `ESTAMP_CLIENT_ID` + `ESTAMP_CLIENT_SECRET` are configured; otherwise
the `SimulatedEStampGateway` issues clearly-marked simulated stamps so the whole flow
works in demo/dev.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-EST |
| Acceptance criteria | SYS-EST-001 (stamp record), SYS-EST-002 (duty slabs), SYS-EST-003 (gateway acquire), SYS-EST-004 (uploaded certificate) |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure stamp record, status transitions, duty slab calculation; no I/O.
- `src/application` — `EStampingService`: acquire / refresh (poll) / attach-uploaded /
  read, owner-scoped.
- `src/ports` — outbound ports (`EStampGateway`, `StampRepo`, `StampBlobStore`,
  `Clock`, `IdGenerator`).
- `src/adapters` — in-memory fakes + the simulated gateway back the unit tests and demo;
  durable mtime-aware JSON store + blob store back production; `HttpEStampGateway`
  implements the provider REST contract on injectable `fetch` (SYS-ENG-002).

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/e-stamping test:unit
```
