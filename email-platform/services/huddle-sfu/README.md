# huddle-sfu (CAP-HDL)

The deployable huddle **signaling + media gateway** for the Workspace-class Email Platform chat
(capability CAP-HDL, together with the pure `services/huddle` package).

A standalone Node process (mirrors the inbound daemon) that fronts `wss://<host>/huddle/ws` behind
Caddy. It authenticates each socket with a webmail-minted HMAC ticket, drives the `HuddleService` for
roster/lifecycle, and chooses the media path by conversation kind: a **DM** huddle is a dumb 1:1
`signal.*` relay (P2P `RTCPeerConnection` in the browser); a **channel** huddle fans out through a
**mediasoup SFU** (a Router per huddle, per-peer send/recv transports, producers + consumers) so many
participants share voice + video. All media stays self-hosted and free (mediasoup + coturn).

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-HDL |
| Acceptance criteria | SYS-CHT-001 (chat huddles) |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts), the shared `@email-platform/huddle` signaling envelope,
and a secret-gated internal HTTP bridge to webmail for system messages. It never imports another
module's internal code and shares no database (SYS-ARCH-002).
