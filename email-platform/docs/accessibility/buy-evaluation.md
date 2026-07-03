# [BUY-EVAL] Build-vs-Buy Accessibility Gate (UI-RISK-01, UI-RISK-02, UI-RISK-08)

When a third-party component or tool is considered (e.g., a shared-mailbox/helpdesk add-on or a
rich-text editor), it must clear this gate before adoption. Otherwise the gap is **accepted and
documented** here with rationale.

## Gate criteria

1. **Current ACR/VPAT** for WCAG 2.2 AA provided by the vendor (UI-A11Y-003).
2. **Keyboard-only pass** of the integrated flow (no traps; logical order) — required for RTEs
   (UI-RISK-02, UI-COMP-002).
3. **Screen-reader pass** (NVDA + VoiceOver minimum) per [`test-plan.md`](./test-plan.md).
4. **§11 conformance review** of the integrated experience (UI-RISK-08), not just the vendor's claims.
5. No regression of our own criteria (UI-A11Y-001).

## Decisions on record

| Risk | Area | Decision | Rationale |
| --- | --- | --- | --- |
| UI-RISK-01 | Collision detection / assignment analytics via "native-Gmail-only" path | **Build in-house** | We implemented presence/collision (`PresenceIndicator`, assertive live region) and an activity timeline ourselves rather than depend on a native-only path that cannot meet UI-QUEUE-003/UI-COLLAB-002. No third-party dependency adopted. |
| UI-RISK-02 | Rich-text composer | **Build on audited primitives** | Composer is built from accessible primitives with keyboard + SR test scripts (SR-3). If a packaged RTE is later adopted it must pass this gate. |
| UI-RISK-08 | Any third-party tool failing a11y | **Gate, then build/accept** | No third-party UI tool is currently in the critical path; any future one runs §11 + AT testing as a buy gate. |
