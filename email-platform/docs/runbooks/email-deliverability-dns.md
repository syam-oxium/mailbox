# Email deliverability & DNS integration

How a customer domain (e.g. `oxiumai.com`) is connected to the platform so mail **routes**,
**authenticates**, and **delivers** — the same record set a provider like Zoho publishes (MX, SPF,
DKIM, DMARC), but pointing at **our own** infrastructure.

## What is real vs. what needs deployed infrastructure

| Capability | Status | Notes |
|---|---|---|
| Domain ownership verification (TXT) | **Real** | `NodeDnsVerifier` does a live `dns.resolveTxt`. Verified against a real published token. |
| DNS record issuance (MX/SPF/DKIM/DMARC) | **Real** | `requiredDnsRecords()` builds the exact record set; per-domain RSA DKIM keys via `NodeDkimKeyGenerator`. |
| Live record verification | **Real** | Admin "Domains" page grades every record against real DNS (`verified` / `not_propagated` / `mismatch`). |
| Outbound send via SMTP relay | **Real, env-gated** | `createOutbound()` uses nodemailer when `SMTP_*` set; otherwise in-memory capture. |
| Outbound DKIM signing | **Real, env-gated** | Signs with `DKIM_*` (the private half of the published DKIM key). |
| Inbound receive over SMTP | **Real code, deploy-bound** | `createSmtpIngestServer()` is a real SMTP daemon; it can only receive internet mail once bound to a public IP with a matching MX record. |

The **local/in-memory profile** cannot receive or send real internet mail: there is no public IP,
no MX pointed at this host, and outbound port 25 is typically blocked. Everything below is what a
real deployment configures.

## The record set we issue per domain

For `<domain>` with platform mail domain `<PLATFORM>` (default `groviamail.com`, override with
`MAIL_PLATFORM_DOMAIN`):

| Record | Host | Type | Value | Purpose |
|---|---|---|---|---|
| Verify | `@` | TXT | `email-platform-site-verification=<token>` | Ownership |
| MX | `@` | MX | `mx1.<PLATFORM>` (pri 10), `mx2.<PLATFORM>` (pri 20) | Inbound routing |
| SPF | `@` | TXT | `v=spf1 include:_spf.<PLATFORM> ~all` | Authorizes our senders |
| DKIM | `<selector>._domainkey` | TXT | `v=DKIM1; k=rsa; p=<per-domain public key>` | Validates our signatures |
| DMARC | `_dmarc` | TXT | `v=DMARC1; p=quarantine; rua=mailto:dmarc@<PLATFORM>; fo=1` | Alignment + reporting |

The admin **Domains** page shows this exact table with a live **Status** column and a
**Re-check records** button.

## Configuration (environment)

Platform mail infrastructure (identity-directory — what the customer's records point at):

```
MAIL_PLATFORM_DOMAIN=groviamail.com
MAIL_MX=mx1.groviamail.com:10,mx2.groviamail.com:20   # optional; derived from platform domain otherwise
MAIL_SPF_MECHANISM=include:_spf.groviamail.com
MAIL_DKIM_SELECTOR=grovia
MAIL_DMARC_POLICY=quarantine                          # none | quarantine | reject
MAIL_DMARC_RUA=dmarc@groviamail.com
```

Outbound relay + signing (mailbox / webmail):

```
SMTP_HOST=smtp.your-relay.com
SMTP_PORT=587                                         # 465 ⇒ implicit TLS, else STARTTLS
SMTP_USER=...
SMTP_PASS=...
DKIM_DOMAIN=oxiumai.com
DKIM_SELECTOR=grovia
DKIM_PRIVATE_KEY=<PEM or base64-encoded PEM>          # the private half of the published DKIM key
```

With none of the `SMTP_*` set, the app runs fully offline (in-memory capture) — so tests and local
dev never touch the network.

## Inbound SMTP gateway (deploy-bound)

The ingest daemon lives in `@email-platform/inbound-security` (`createSmtpIngestServer`). Because a
service may not import another service, the composition (pipeline + mailbox delivery) is wired at
the deployment entrypoint. Minimal example:

```js
// ops/smtp-gateway.mjs — run on the public MX host: node ops/smtp-gateway.mjs
import { createInboundSecurity, createSmtpIngestServer } from '@email-platform/inbound-security';
import { createMailbox } from '@email-platform/mailbox';

const { service: inbound } = createInboundSecurity();
const { service: mailbox } = createMailbox({ owner: 'postmaster@oxiumai.com' });

const gateway = createSmtpIngestServer(
  {
    inbound,
    ids: { next: (p) => `${p}-${Date.now()}` },
    // Production: plug mailauth here to compute real SPF/DKIM/DMARC from the raw message.
    // authenticate: async (raw, ctx) => runMailauth(raw, ctx),
    deliver: (m) =>
      mailbox.receive({
        from: m.from,
        to: m.to,
        subject: m.subject,
        body: m.body,
        messageIdHeader: m.messageIdHeader,
      }),
  },
  { onError: (err) => console.error('ingest failed', err) },
);

await gateway.listen(25); // bind :25 behind the MX record
```

Delivery decision: only `deliver` / `banner` dispositions reach the inbox; `spam` / `quarantine` /
`reject` are withheld and retained by the pipeline (journal + quarantine store).

### Infrastructure this requires (why the sandbox can't do it)

1. **Public IP + inbound port 25** reachable from the internet.
2. **MX record** for the domain pointing at that host (`mx1.<PLATFORM>` → this IP). Verify it shows
   `verified` on the Domains page first.
3. **PTR / reverse DNS** for the sending IP matching the MX host (major receivers reject otherwise).
4. **TLS certificate** for STARTTLS on the gateway.
5. For **outbound**: either port-25 egress to recipient MX (usually blocked on cloud/dev — use a
   submission relay on 587 instead) plus SPF/DKIM/DMARC alignment so the signed mail passes.

## Verifying end to end

1. Admin → **Domains** → add the domain. We mint the token + a per-domain DKIM key.
2. Publish the records from the table at your DNS host (GoDaddy, Cloudflare, …).
3. Click **Re-check records** — each row flips to **Verified** as DNS propagates.
4. Point the inbound gateway + outbound relay/signing env at the same domain.
5. Send a test message to/from the domain and confirm SPF/DKIM/DMARC `pass` at the receiver.
