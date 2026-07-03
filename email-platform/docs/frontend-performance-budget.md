# Frontend Performance Budget (UI-PERF-001/002/003/004)

| ID | Budget | Target | How it is met |
| --- | --- | --- | --- |
| UI-PERF-001 | Large lists stay smooth | Render only the visible window | `VirtualList` / `computeWindow` (tested) renders < 40 of 5000 rows |
| UI-PERF-002 | Initial interactive load (TTI) | < 3 s mid-range / typical network | Route-level code splitting, server components, minimal client JS; optimistic UI via `Toast`/Undo so interactions feel instant |
| UI-PERF-003 | Real-time presence/collision | propagate ~1–2 s | Presence channel pushes; assertive live region announces immediately on receipt |
| UI-PERF-004 | Data/CPU constraints | lazy media, no main-thread blocking | Attachments/previews lazy-loaded; HTML sanitised off the render hot path; windowed lists avoid large DOM |

## Verification

- Windowing/optimistic behaviour is unit-tested (`apps/webmail/test/queue-interactions.test.tsx`).
- TTI and main-thread budgets are measured by Lighthouse CI / Playwright trace in the browser lane
  (staging), asserted against the targets above; they are not measured in the in-memory unit sandbox.
