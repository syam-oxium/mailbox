# chat (CAP-CHT)

Real-time workspace chat for the Workspace-class Email Platform.

Channels and 1:1 DMs: create a channel, start (or find) a DM, post messages, read history, and
receive messages live via a realtime port. Conversations and messages are persisted durably.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-CHT |
| Acceptance criteria | SYS-CHT-001 |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure domain core: `Conversation`, `ChatMessage`, and pure helpers
  (`dmId` for a stable order-independent DM id, `sanitizeBody`, `canSee`). No I/O, clock, or random.
- `src/application` — `ChatService`: list/create conversations, `ensureDm`, `sendMessage`
  (persist → publish), `listMessages`, `subscribe`, and lazy `ensureDefaultChannels()`.
- `src/ports` — outbound port interfaces (`ChatRepo`, `ChatRealtime`, `Clock`, `IdGenerator`).
- `src/adapters` — concrete adapters. In-memory fakes back the unit tests; a durable mtime-aware
  JSON store (`FileChatRepo`, two files: conversations + messages) backs production (SYS-ENG-002).
  `InProcessChatRealtime` wraps a Node EventEmitter — a single shared instance fans messages out to
  every connected client of one Next.js standalone process (NATS/Redis is a drop-in swap).

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/chat test:unit
```
