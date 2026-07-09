# external-mailbox (CAP-INT)

Connect **external email accounts** (Gmail, Outlook, or any IMAP/SMTP host) to the platform so a
user's webmail can read and send from addresses hosted elsewhere — the "use this as my one mailbox"
integration (capability CAP-INT, alongside `api-gateway` and `migration`).

A pure hexagonal service:

- **domain** — `ExternalAccount`: a user's linked account (provider, address, connection method,
  connection state). No I/O, no clock, no crypto.
- **application** — `ExternalMailboxService`: add/list/remove accounts, test a connection, list
  folders/messages and send via the connector, and drive the OAuth connect flow (auth-url →
  callback → tokens) for providers that disallow password IMAP.
- **ports (outbound)** — `ExternalAccountRepo` (persistence), `ExternalMailConnector` (IMAP/SMTP
  session ops), `MailOAuthConnector` (provider sign-in), `Clock`/`IdGenerator` seams.
- **adapters** — `FileExternalAccountRepo` (JSON on the shared volume) + `InMemoryExternalAccountRepo`
  (unit tests), `ImapSmtpConnector` (imapflow/nodemailer), `googleMailConnector` /
  `microsoftMailConnector` (OAuth, dormant until `GOOGLE_`/`MICROSOFT_` client env is set — mirrors
  the external-calendar pattern), `SystemClock`/`RandomIds`.

The webmail app composes this service in `apps/webmail/lib/platform.ts` and exposes it through
server actions (`apps/webmail/lib/external-mail-actions.ts`) and the `/mail/accounts/[id]` +
Settings → External accounts surfaces.

## Capability & traceability

| Field        | Value                                                                      |
| ------------ | -------------------------------------------------------------------------- |
| Capability   | CAP-INT — integrations: external providers in/out of the platform          |
| Requirements | SYS-ARCH-003 (hexagonal, pure domain core), SYS-ENG-002 (in-memory fakes)  |
| Contracts    | Cross-module DTOs live in `packages/contracts` (API/event contracts); this |
|              | module exports its own service types and never imports another module's    |
|              | internal layers.                                                            |

## Secrets

Credentials (passwords / OAuth tokens) are stored by the repo adapter on the platform's data volume
and never leave the server; the browser only ever sees account metadata and connection state.
OAuth client ids/secrets come from the environment at call time (fail-fast when missing) — never
hardcoded (see `mailOAuthFromEnv`).

## Tests

`tests/unit/external-mailbox.test.ts` exercises the service over the in-memory repo + fake
connectors: add/list/remove, connection testing, folder/message listing, send, and the OAuth
connect flow (including the not-configured error path).
