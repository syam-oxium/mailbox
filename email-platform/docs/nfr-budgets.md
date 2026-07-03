# Non-Functional Requirement Budgets (SYS-NFR-\*)

These budgets/SLOs are the contract for the platform's runtime behaviour. The machine-readable source
of truth is [`nfr-budgets.json`](./nfr-budgets.json); it is asserted in CI
(`tests/acceptance/src/governance.test.ts`) so the numbers cannot silently drift.

| ID | Budget | Target | How it is met |
| --- | --- | --- | --- |
| SYS-NFR-001 | Availability | 99.9% (≤43.2 min/mo) | Stateless services, multi-AZ, health/readiness probes, rolling deploys |
| SYS-NFR-002 | API latency | p95 ≤ 300 ms, p99 ≤ 800 ms | In-process composition, indexed stores, caching |
| SYS-NFR-003 | Webmail interactive | p95 ≤ 2 s | Code-splitting, virtualized lists, server components |
| SYS-NFR-004 | Throughput | ≥ 200 msg/s in/out | Queue-backed MTA, horizontal workers |
| SYS-NFR-006 | Object durability | 11 nines | Object store replication |
| SYS-NFR-007 | RPO/RTO | RPO 15 min / RTO 60 min | Continuous WAL shipping + tested restores |
| SYS-NFR-010 | Capacity | 100k mailboxes, 50 GB each | Sharded storage |
| SYS-NFR-011 | Max message size | 50 MB | Enforced at MTA + mailbox |
| SYS-NFR-012 | Scalability | Horizontal, stateless | No sticky state in services |
| SYS-NFR-014 | Observability | Metrics + traces + structured logs | OpenTelemetry conventions |
| SYS-NFR-015 | Alerting | Configured | Alert center (SYS-WAM-004) routes to owners |
| SYS-NFR-017 | Backup | Daily, 35-day retention, quarterly restore test | Snapshot + restore drills |

## Verification posture (sandbox vs production)

The **budgets and the mechanisms that satisfy them** (stateless services, health probes, queue-backed
workers, virtualization, backup config) are implemented and asserted structurally in CI. The **measured
runtime numbers** (real availability, p95/p99 under load, restore-time drills) are produced by the
staging/production load and DR harnesses (k6 + chaos/restore drills) which run against deployed
infrastructure, not the in-memory unit sandbox. This document + `nfr-budgets.json` are the budgets those
harnesses assert against.
