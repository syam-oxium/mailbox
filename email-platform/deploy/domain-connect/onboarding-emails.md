# DNS-provider onboarding emails

Ready-to-send drafts for the three Domain Connect contacts. Send **after** the template PR is
open on [Domain-Connect/Templates](https://github.com/Domain-Connect/Templates) so each email can
link to it — replace `<PR-URL>` with the actual pull-request URL first. Send from
geenadsglobaltech@gmail.com so replies land where we monitor them.

---

## 1. GoDaddy

**To:** domainconnect@godaddy.com
**Subject:** New Domain Connect template: Threadmail (threadmail.space) — mail service

Hello Domain Connect team at GoDaddy,

I'm the operator of Threadmail (https://threadmail.space), a self-hosted email platform that
gives customers mailboxes on their own domains. Today our onboarding asks domain owners to
copy-paste five DNS records (MX, SPF, DKIM, DMARC, and an ownership-verification TXT) into their
DNS provider's control panel, and Domain Connect would replace that with a single consent screen.

We have submitted our template to the Domain-Connect/Templates registry:

- Template: `threadmail.space.mail.json` (providerId `threadmail.space`, serviceId `mail`)
- Pull request: <PR-URL>
- The template was validated with the Online Editor (apex and subdomain apply tests) and
  dc-template-linter; it uses SPFM for SPF, sets `syncPubKeyDomain` for signed requests
  (key published at `_dck1.threadmail.space`, RS256), and `syncRedirectDomain` for the
  redirect back to our console.

Both of the domains currently on our platform are registered with GoDaddy, so you are the first
provider we would like to be live with. Could you let us know:

1. Your expected timeline for syncing newly merged registry templates into production?
2. Whether there are any GoDaddy-specific requirements beyond the merged template — e.g. a
   separate onboarding form, signature verification checks, or terms we should complete in
   advance?

Happy to provide anything else you need — test domains, keys, or a walkthrough of the flow.

Thank you,
Threadmail
https://threadmail.space
geenadsglobaltech@gmail.com

---

## 2. Cloudflare

**To:** domain-connect@cloudflare.com
**Subject:** New Domain Connect template: Threadmail (threadmail.space) — mail service

Hello Domain Connect team at Cloudflare,

I operate Threadmail (https://threadmail.space), a self-hosted email platform that hosts
mailboxes on customers' own domains. To connect a domain, owners currently copy five DNS records
(MX, SPF, DKIM, DMARC, verification TXT) into their DNS dashboard by hand; we would like
Cloudflare-managed zones to get the one-click Domain Connect experience instead.

Our template has been submitted to the Domain-Connect/Templates registry:

- Template: `threadmail.space.mail.json` (providerId `threadmail.space`, serviceId `mail`)
- Pull request: <PR-URL>
- It passed the registry's Online Editor validation (apex and subdomain apply tests) and
  dc-template-linter. SPF is expressed as SPFM so it merges with existing SPF records, requests
  are RS256-signed against `syncPubKeyDomain` (`_dck1.threadmail.space`), and DMARC carries
  `essential: OnApply` so users keep control of their policy.

Could you let us know:

1. Your timeline and process for picking up newly merged registry templates?
2. Any Cloudflare-specific requirements for service providers — e.g. additional review,
   signature verification specifics, or constraints for zones behind the proxy?

We're glad to provide test domains or anything else useful for evaluation.

Thank you,
Threadmail
https://threadmail.space
geenadsglobaltech@gmail.com

---

## 3. IONOS

**To:** domain_connect_admin@domain.ionos.com
**Subject:** New Domain Connect template: Threadmail (threadmail.space) — mail service

Hello Domain Connect team at IONOS,

I'm writing from Threadmail (https://threadmail.space), a self-hosted email platform providing
mailboxes on customer-owned domains. Setting up a domain currently requires owners to manually
create five DNS records (MX, SPF, DKIM, DMARC, and an ownership-verification TXT); we would like
IONOS customers to be able to apply them through Domain Connect instead.

Our template is submitted to the Domain-Connect/Templates registry:

- Template: `threadmail.space.mail.json` (providerId `threadmail.space`, serviceId `mail`)
- Pull request: <PR-URL>
- Validation: Online Editor apply tests on apex and subdomain, plus dc-template-linter. The
  template uses SPFM for SPF merging, RS256-signed requests via `syncPubKeyDomain` (public key
  at `_dck1.threadmail.space`), and `syncRedirectDomain` for the return redirect.

Could you share:

1. Your expected timeline for deploying newly merged registry templates to IONOS zones?
2. Any IONOS-specific onboarding requirements for service providers — additional review steps,
   signature verification details, or partner agreements we should start on now?

Happy to supply test domains, keys, or further detail on the flow.

Thank you,
Threadmail
https://threadmail.space
geenadsglobaltech@gmail.com
