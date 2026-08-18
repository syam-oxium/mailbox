# drive (CAP-DRV)

Drive storage for the Workspace-class Email Platform: per-user files and folders,
accounted per organisation against a fixed pool of server disk.

A dedicated pool (`STORAGE_POOL_BYTES`, default 50 GB) is divided between the
organisations — equal shares unless an admin pins a per-org quota in the admin console
(`quota-overrides.json`). Every upload passes three admission gates, in order: real
volume head-room via statfs (`STORAGE_DISK_RESERVE_BYTES`, default 2 GB — the server
must never fill, whatever the ledgers say), the pool total, and the organisation's
share. Admission + commit is serialized so concurrent uploads cannot race past the
gates; a failed node save deletes the just-written blob. Trashed items keep counting
until deleted forever. Cross-owner access always reads as "not found" so ids never
leak existence.

The webmail app composes this service (`/mail/drive`, `/api/drive/*`); the admin
console reads `storageOverview()` and pins quotas on its `/storage` page. Organisation
resolution is a port (`OrgDirectory`) adapted onto the identity directory by each app —
this module never imports another module's internals.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-DRV |
| Acceptance criteria | SYS-DRV-001 (files/folders/trash), SYS-DRV-002 (org pool split + overrides), SYS-DRV-003 (disk-reserve admission gate), SYS-DRV-004 (admin storage management) |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure node model (folders/files/trash) and quota math (equal split,
  overrides, byte formatting); no I/O.
- `src/application` — `DriveService`: browse / upload / download / rename / move /
  trash lifecycle, the three admission gates, per-org usage and the admin overview.
- `src/ports` — outbound ports (`DriveRepo`, `DriveBlobStore`, `QuotaOverrideStore`,
  `DiskMonitor`, `OrgDirectory`, `Clock`, `IdGenerator`).
- `src/adapters` — in-memory fakes for tests/demo; durable mtime-aware JSON store,
  sidecar blob store and the statfs disk monitor for production.

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/drive test:unit
```
