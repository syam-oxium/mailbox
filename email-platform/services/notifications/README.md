# notifications (CAP-NTF)

Browser notifications for the Workspace-class Email Platform: the per-account decision
about being asked to enable them, and the authorized fan-out of the events worth
interrupting someone for.

The platform asks each user to enable browser notifications **once per login** until
they answer in a way that ends the asking. "Not now" is a soft no — it lasts the rest of
that session (so a page reload does not re-open the dialog) and returns at the next
login. "Don't ask again" is permanent and stored against the ACCOUNT, so it follows the
user to every device instead of being re-asked on their next browser. "Enabled" stops
the service asking, but the live browser permission still governs client-side: a user
who later revokes permission is asked again rather than going silently un-notified.

Three kinds are published today — `mail.received`, `huddle.started` and
`huddle.invited`. Every event carries an explicit recipient list computed by the
publisher, and the transport re-checks recipiency **and** the user's category
preferences on each event before delivering, so a new transport cannot widen the
audience by accident. Events carry an already-rendered title/body plus an `href`:
routing belongs to the web app, and for huddles that href is the auto-join deep link,
which is what makes a notification click land straight in the call.

The webmail app composes this service (`/api/notifications/stream`, one SSE connection
per signed-in tab) and owns every publisher: inbound mail filing, the SFU→chat huddle
bridge, and the "ring someone into a huddle" action. Chat message notifications are
deliberately NOT duplicated here — those stay governed per conversation by the chat
service — and the chats screen suppresses its own desktop notification for huddle
lifecycle posts and rings so one event never raises two popups.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-NTF |
| Acceptance criteria | SYS-NTF-001 (ask once per login; "don't ask again" is permanent and per account), SYS-NTF-002 (new-mail notification deep-linked to the thread), SYS-NTF-003 (huddle started / invited, click joins the call), SYS-NTF-004 (per-recipient authorization + category preferences on every event) |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure preference model (prompt states, category toggles, the
  session-scoped "may we ask?" rule) and the event model (kinds, recipiency, the
  category gate); no I/O.
- `src/application` — `NotificationsService`: read/record preferences, decide whether to
  prompt, publish events, and hand a transport a subscription already filtered to one
  user.
- `src/ports` — outbound ports (`PrefsRepo`, `NotificationBus`, `Clock`, `IdGenerator`).
- `src/adapters` — in-memory fakes for tests/demo; a durable mtime-aware JSON store for
  preferences and an in-process EventEmitter bus for fan-out. The bus is the seam a
  multi-node deployment swaps for NATS/Redis without touching publishers.

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/notifications test:unit
```
