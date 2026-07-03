# SRS (Software Requirements Specifications)

The two authoritative specifications live at the project root (one level above this monorepo):

- `../../../01-System-Backend-Requirements.md` — System & Backend Requirements (`SYS-*`).
- `../../../02-Frontend-UIUX-Accessibility-Requirements.md` — Frontend UI/UX & Accessibility (`UI-*`).

Every `SYS-*` and `UI-*` ID is tracked in [`../traceability/matrix.yaml`](../traceability/matrix.yaml),
which the `traceability:check` gate validates on every `pnpm verify`.
