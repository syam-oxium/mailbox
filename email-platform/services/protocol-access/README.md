# protocol-access (CAP-MBX)

Implements **CAP-MBX** (§4.14 (client access)) of the Workspace-class Email Platform.

Client access surface: a **real POP3S retrieval server** and **authenticated SMTP submission**
(implicit-TLS and STARTTLS) so any standard mail app — iOS Mail ("Other → POP"), Outlook,
Thunderbird — can read and send a platform mailbox. IMAP is not implemented yet (POP3 + submission
only).

## Capability & traceability

| Field               | Value                                      |
| ------------------- | ------------------------------------------ |
| Capability          | CAP-MBX                                    |
| Spec section        | §4.14 (client access)                      |
| Acceptance criteria | SYS-MBX-007 (code notes SYS-PROTO-001/002) |

Requirement → code → test traceability is tracked in `docs/traceability/matrix.yaml`.

## What runs in production

`src/daemon.ts` — a standalone stateless daemon (compose service `protocol`), the same shape as the
:25 inbound daemon:

- **POP3S :995** — RFC 1939-conformant session (`application/pop3.ts`: stable message numbers,
  UIDL/TOP/CAPA/NOOP, byte-stuffing, per-maildrop lock, durable DELE committed at QUIT) behind a
  line-driven TLS transport (`adapters/inbound/pop3-server.ts`) with auth-failure tarpitting.
- **SMTP submission :465 (TLS) / :587 (STARTTLS)** — `adapters/inbound/submission-server.ts` over
  `smtp-server`: AUTH PLAIN/LOGIN is mandatory, the `domain/submission.ts` policy gates recipients,
  size, and From-domain alignment, then the parsed message is handed to webmail.
- **All durable state lives in webmail** (the sole mailbox writer): auth checks, maildrop listings,
  RFC 822 synthesis, deletions (→ Trash), and sends (→ `sendComposed`/`reply`, which DKIM-signs,
  files the Sent copy, and relays) go over `adapters/outbound/webmail-gateway.ts` to the
  secret-gated `/api/protocol/*` endpoints (`x-protocol-secret`, defaulting to `INBOUND_SECRET`).
- **TLS**: terminated in-daemon with the certificate Caddy obtains for `MAIL_CLIENT_HOSTNAME`
  (`adapters/inbound/tls-material.ts` reads the read-only `caddy_data` mount, waits for first
  issuance, and hot-swaps renewals). `PROTOCOL_INSECURE_DEV=true` is the local-dev escape hatch.

Users find their settings in webmail: **Settings → "Use in other mail apps"**.

## Environment

| Variable                                                           | Default                 | Meaning                                             |
| ------------------------------------------------------------------ | ----------------------- | --------------------------------------------------- |
| `POP3S_PORT` / `SUBMISSION_TLS_PORT` / `SUBMISSION_STARTTLS_PORT`  | `995` / `465` / `587`   | Listener ports; `0` disables one.                   |
| `WEBMAIL_PROTOCOL_URL`                                             | `http://127.0.0.1:3000` | Webmail origin for the gateway.                     |
| `PROTOCOL_SECRET` (falls back to `INBOUND_SECRET`)                 | —                       | Shared secret for `/api/protocol/*`.                |
| `MAIL_CLIENT_HOSTNAME`                                             | `localhost`             | Advertised hostname (banner, EHLO, cert lookup).    |
| `PROTOCOL_TLS_KEY`/`PROTOCOL_TLS_CERT` or `PROTOCOL_TLS_CADDY_DIR` | —                       | TLS material source.                                |
| `SUBMISSION_MAX_RECIPIENTS` / `SUBMISSION_MAX_BYTES`               | `100` / 30 MiB          | Submission policy caps.                             |
| `PROTOCOL_INSECURE_DEV`                                            | `false`                 | Dev only: self-signed cert + insecure auth allowed. |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002) — the webmail hand-off is plain HTTP.

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure domain core (submission policy validation; no I/O).
- `src/application` — the socket-free POP3 session state machine.
- `src/ports` — outbound port interfaces (`MailStorePort`, `Authenticator`, `SubmitPort`,
  `MaildropLocks`).
- `src/adapters` — inbound transports (POP3 TLS server, SMTP submission server, TLS material) and
  outbound stores (webmail HTTP gateway; in-memory fakes back the unit tests, SYS-ENG-002).

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/protocol-access test:unit
```

Unit tests cover the session state machine (RFC behaviors incl. stable numbering, dot-stuffing,
UIDL/TOP, durable QUIT, maildrop locks), real-socket POP3 transport sessions (plaintext + TLS),
real-socket SMTP submission via nodemailer (auth, bucketing, spoof/size/cap rejections), and the
webmail gateway's HTTP contract.
