# huddle (CAP-HDL)

Self-hosted, free voice/video huddles for the Workspace-class Email Platform chat.

A Huddle is a live audio/video session on a conversation (a 1:1 DM or a multi-party channel). This
package owns the **pure huddle domain** (participants, lifecycle, signed-ticket claims, and the
signaling envelope shared with the gateway) and the `HuddleService` (start/join/leave, mute/video,
`canSee` authorization, and the "🎧 Huddle started / ended" system messages posted via an injected
chat bridge), with in-memory + file-backed adapters. Media (WebRTC) is negotiated in the browser and
relayed by the `huddle-sfu` gateway — this package touches no socket, no `MediaStream`, and no clock
or randomness except through injected ports.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-HDL |
| Acceptance criteria | SYS-CHT-001 (chat huddles) |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts) plus its own typed signaling envelope. It never imports
another module's internal code and shares no database (SYS-ARCH-002); reuse of chat's `canSee` is
through an injected `Authz` port, not a cross-service import.
