# Domain Connect (Phase 0 — artifacts only)

This directory holds the [Domain Connect](https://www.domainconnect.org/) template and submission
material for the Threadmail install at **threadmail.space**. Nothing here ships in a product image —
it is the paperwork that lets DNS providers (GoDaddy, Cloudflare, IONOS, …) apply our mail record
set with one click instead of the customer copy-pasting five records from the admin console.

| File | Purpose |
|------|---------|
| `threadmail.space.mail.json` | The template, in the exact shape the [Domain-Connect/Templates](https://github.com/Domain-Connect/Templates) registry accepts |
| `PR-SUBMISSION.md` | Ready-to-use PR title + body for the registry repo |
| `onboarding-emails.md` | Ready-to-send intro emails to the GoDaddy / Cloudflare / IONOS Domain Connect teams |

The record set mirrors what `services/identity-directory/src/domain/dns-records.ts` issues today
(verification TXT, MX, SPF, DKIM at selector `grovia`, DMARC) — the template is just the same set
expressed in registry conventions (`SPFM` instead of a raw SPF TXT, `txtConflictMatchingMode` on
records that must stay unique, `essential: "OnApply"` on DMARC).

## How the template is used (synchronous flow)

Once merged and deployed by a DNS provider, the admin console sends the domain owner to their DNS
provider's apply URL. The three template variables travel as query parameters:

```
https://<dns-provider-api>/v2/domainTemplates/providers/threadmail.space/services/mail/apply
    ?domain=customer-domain.com
    &verifytoken=<token from the domain registration>
    &dkimp=<base64 SPKI DKIM public key for that domain>
    &dmarcrua=<aggregate-report mailbox>
    &redirect_uri=https://threadmail.space/...        (why syncRedirectDomain is set)
    &sig=<RS256 signature over the query string>
    &key=_dck1
```

The provider shows the user a consent screen, applies the five records, and redirects back.
`%verifytoken%`, `%dkimp%`, and `%dmarcrua%` are per-domain values the identity-directory service
already generates; everything else in the template (MX target, SPF ip4, DKIM selector) is fixed.

## Request signing (`syncPubKeyDomain` / `_dck1`)

The template sets `syncPubKeyDomain: "threadmail.space"`, so providers verify `sig=` against a
public key published in our own DNS. The `key=_dck1` parameter names the TXT label to query:
`_dck1.threadmail.space`. Each TXT string carries one part of the key:

```
p=<part number, starting at 1>,a=RS256,d=<base64 SPKI chunk>
```

A 2048-bit RSA SPKI is ~392 base64 characters — longer than the 255-character TXT string limit —
so the key is split across multiple TXT records at the same label (`p=1`, `p=2`, …) and providers
reassemble the parts in order. Only RS256 is currently supported by the spec.

The **private** half never leaves the server: it lives on the `appdata` volume (mounted at `/data`,
same volume as the identity/domain stores) and services read its location from the
`DOMAIN_CONNECT_SIGNING_KEY_PATH` environment variable
(e.g. `DOMAIN_CONNECT_SIGNING_KEY_PATH=/data/domain-connect/signing-key.pem`). Do not commit it,
bake it into an image, or put it in `.env` files.

### Generating the keypair and the `_dck1` TXT value

Commands only — run on the VPS (or locally, then move the private key to the data volume):

```bash
# 1. RS256 keypair (2048-bit RSA). The private key goes on the data volume ONLY.
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 \
  -out domain-connect-signing-key.pem

# 2. Extract the public half as SPKI (PEM).
openssl pkey -in domain-connect-signing-key.pem -pubout \
  -out domain-connect-signing-pub.pem

# 3. Base64 SPKI on a single line (strip the PEM armor).
d=$(grep -v '^-----' domain-connect-signing-pub.pem | tr -d '\n')

# 4. Emit the _dck1 TXT value(s). Each line below is published as its own TXT record
#    at _dck1.threadmail.space; parts are numbered from 1 per the Domain Connect spec.
#    200-char chunks keep every string safely under the 255-char TXT limit.
echo "$d" | fold -w 200 | awk '{ printf "p=%d,a=RS256,d=%s\n", NR, $0 }'

# 5. Install the private key on the data volume and lock it down.
#    (docker cp / scp into the appdata volume, then:)
#    mkdir -p /data/domain-connect
#    mv domain-connect-signing-key.pem /data/domain-connect/signing-key.pem
#    chmod 600 /data/domain-connect/signing-key.pem
```

## Submission process

The registry's rules are binding — see the
[Template Quality Guidelines](https://github.com/Domain-Connect/Templates#template-quality-guidelines).

1. **Serve the logo.** The PR checklist verifies `logoUrl` — `https://threadmail.space/logo.svg`
   must actually resolve before submitting.
2. **Test in the Online Editor** (<https://domainconnect.paulonet.eu/dc/free/templateedit>):
   load the template, run "Check template", fill in the variables, "Test apply template" against
   a domain **apex** and again with a **subdomain** (`host` set), then "Copy Markdown" for each —
   PRs without editor test links are not reviewed.
3. **Lint it** with [dc-template-linter](https://github.com/Domain-Connect/dc-template-linter):
   `dc-template-linter threadmail.space.mail.json` — zero findings expected (SPFM instead of raw
   SPF TXT, `syncPubKeyDomain` set, no `warnPhishing`, conflict matching on verification/DMARC).
4. **Open the PR** against `Domain-Connect/Templates` with the file at the repo root, named
   `threadmail.space.mail.json` (`providerId.serviceId.json`), using their PR template verbatim —
   `PR-SUBMISSION.md` in this directory has the prepared title/body; paste the editor links in.
5. **Email the DNS providers** (`onboarding-emails.md`) — merging into the registry does not
   deploy the template anywhere; each provider syncs it on their own schedule and some require a
   direct request.

## Per-operator note (self-hosting)

Domain Connect templates are identified by `providerId` — which must be a domain the operator
controls, since providers verify signatures against `_dck1.<syncPubKeyDomain>`. This template is
specific to **this** install (threadmail.space, MX `mail.threadmail.space`, SPF
`ip4:187.127.189.84`). Every self-hosting operator must submit their **own** template with their
own domain as `providerId`/`syncPubKeyDomain`, their own MX host and sending IP, and their own
signing keypair. Treat this directory as the worked example to copy, not a shared artifact.
