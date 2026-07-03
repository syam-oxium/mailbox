# ADR 0003 — Stubbed-but-real infra; relay-default sending (F2)

## Status

Accepted.

## Context

Real external deliverability (earning inbox trust at Gmail/Outlook), production spam ML, and live
IMAP/CalDAV daemons cannot be built/operated in this environment, and Doc-1 §1.4 acknowledges the
true scale. F2 (own-IP vs relay) is configurable per deployment (Doc-1 §2.3).

## Decision

- Provide **real domain logic + contracts** for every capability, with **outbound adapters bound to
  local infra** (Postgres, Redis, NATS, MinIO, OpenSearch via `deploy/compose`).
- Network-to-external-receiver behaviour (actual SMTP delivery, reputation at third parties) is
  **simulated behind `SenderPort`** and recorded in the matrix as `accepted_gap` where a MUST cannot
  be physically met here, cross-referenced to UI-RISK-01 / Doc-1 RISK-04.
- Default `SENDING_MODE=relay` (smart-host) per Doc-1 §4.13 guidance.

## Consequences

- The platform is fully exercisable end-to-end locally; the swap to real transport is an adapter
  change, not a domain change.
- Accepted gaps are explicit and auditable, never silent (Doc-1 §12.6).
