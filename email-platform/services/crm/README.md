# crm (CAP-CRM)

WhatsApp CRM for the Workspace-class Email Platform: a shared inbox on the Meta WhatsApp Cloud
API, contacts, and sales pipelines.

Ported from the [wacrm](https://github.com/ArnasDon/wacrm) template — the Meta transport semantics
and webhook handling follow it; the persistence, auth and UI are this platform's (file stores,
one session, one design system) rather than wacrm's Supabase stack.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-CRM |
| Acceptance criteria | SYS-CRM-001 (contacts), SYS-CRM-002 (inbox), SYS-CRM-003 (pipelines), SYS-CRM-004 (connection settings) |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts`. It never imports another module's internal code and shares no database
(SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure domain core: contacts, conversations, messages, pipelines, phone
  normalisation, and the Meta webhook payload parser (no network, no clock, no store).
- `src/application` — use cases, split by area: `CrmContactsService`, `CrmInboxService`,
  `CrmPipelineService`, with a `CrmService` facade over the three.
- `src/ports` — outbound interfaces (`CrmRepo`, `WhatsAppGateway`, `WhatsAppSettingsStore`,
  `Clock`, `IdGenerator`).
- `src/adapters` — an in-memory fake backs the unit tests; a durable mtime-aware JSON store
  (`FileCrmRepo`) backs production (SYS-ENG-002); `MetaWhatsAppGateway` is the live Cloud API
  client, `UnconfiguredWhatsAppGateway` stands in until credentials are set, and
  `DynamicWhatsAppGateway` re-resolves credentials on every call so values saved from CRM
  settings apply without a restart. `FileWhatsAppSettingsStore` persists saved credentials to
  `whatsapp-settings.json` (0600, atomic temp+rename).

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Configuration

Credentials resolve per call through `WhatsAppConfig`, from two sources:

1. **CRM settings page** (preferred) — an admin (`crm.settings.manage`) pastes each value into
   its expandable section; the value is validated, persisted to `whatsapp-settings.json` in the
   CRM store dir (0600), and takes effect immediately via `DynamicWhatsAppGateway`. The UI only
   ever shows presence and a masked hint, never the value.
2. **Environment variables** (fallback, for automated deploys) — a saved value overrides its
   env var; clearing it in the UI falls back to env again.

| Variable | Required* | Purpose |
| --- | --- | --- |
| `WHATSAPP_PHONE_NUMBER_ID` | yes | Meta's id for the business number that sends and receives. |
| `WHATSAPP_ACCESS_TOKEN` | yes | Permanent system-user token with `whatsapp_business_messaging`. |
| `WHATSAPP_APP_SECRET` | yes | Verifies the `x-hub-signature-256` on inbound webhooks. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | yes | Echoed during Meta's webhook handshake. |
| `WHATSAPP_API_VERSION` | no | Graph API version; defaults to `v21.0`. Env-only. |
| `WHATSAPP_API_BASE_URL` | no | Graph host override, for tests against a stub. Env-only. |
| `CRM_STORE_DIR` | no | Store location; defaults to `<IDENTITY_STORE_DIR>/crm`. |

\* "Required" means required from **either** source — each of the four credentials can come
from CRM settings instead of env. With no send-capable pair (phone number id + access token)
the module still renders and reports itself not connected; sending raises a message pointing at
CRM settings. The app secret **fails closed** — inbound webhooks are rejected until it is
configured, because an unsigned endpoint lets anyone fabricate conversations.

Webhook URL to register in the Meta dashboard (subscribe to the `messages` field):

```
https://<your-domain>/api/crm/whatsapp/webhook
```

## Behaviour worth knowing

- **Dedupe by phone.** Contacts are keyed on the digits-only number, so one subscriber never ends
  up with two records splitting their history. Trunk-zero variants are treated as the same number.
- **Message ids are the join key.** Meta retries webhooks until it gets a 200, so a redelivered
  `wamid` is skipped rather than duplicated, and delivery statuses match on it.
- **Statuses only move forward.** `sending → sent → delivered → read`, with `failed` terminal;
  Meta delivers these out of order often enough that a late `sent` would otherwise undo a `read`.
- **The 24-hour service window is enforced.** Free-form replies are refused once it closes (Meta
  would reject them anyway); only an approved template can reopen the conversation.
- **Failed sends stay visible.** The message row is written before the Meta call, so a send that
  fails leaves a failed bubble carrying Meta's reason instead of vanishing.

## Testing

```bash
pnpm --filter @email-platform/crm test:unit
```
