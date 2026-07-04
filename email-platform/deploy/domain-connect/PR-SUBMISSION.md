# PR for Domain-Connect/Templates

Ready-to-use title and body for submitting `threadmail.space.mail.json` to
<https://github.com/Domain-Connect/Templates>. The body follows the repo's
`.github/pull_request_template.md` structure exactly (the registry rejects PRs that alter it).
Before opening the PR, replace the two `PASTE-EDITOR-LINK` placeholders with the "Copy Markdown"
links from the Online Editor (one apex test, one subdomain test) — they must match the submitted
template byte-for-byte.

---

## Title

```
New template: threadmail.space.mail.json (Threadmail Email)
```

## Body

```markdown
# Description

New template for Threadmail (https://threadmail.space), a self-hosted email platform. The
template applies the complete mail record set for a customer domain in one step: MX to our
ingest server, SPF via SPFM, a per-domain DKIM public key at the fixed selector
`grovia._domainkey`, a DMARC quarantine policy with a per-domain aggregate-report address, and a
prefix-scoped ownership-verification TXT.

All three variables are narrowly scoped: `%verifytoken%` is embedded in the fixed prefix
`email-platform-site-verification=`, `%dkimp%` is only the `p=` value inside a fixed
`v=DKIM1; k=rsa;` record at a fixed host label, and `%dmarcrua%` is only the mailbox inside a
fixed `v=DMARC1` policy. Requests are signed (RS256); the public key is published at
`_dck1.threadmail.space` per `syncPubKeyDomain`. `syncRedirectDomain` is set because the
synchronous flow uses `redirect_uri` back to the Threadmail admin console.

Contact: geenadsglobaltech@gmail.com

## Type of change

Please mark options that are relevant.

- [x] New template
- [ ] Bug fix (non-breaking change which fixes an issue in the template)
- [ ] New feature (non-breaking change which adds functionality to the template)
- [ ] Breaking change (fix or feature that would cause existing template behavior to be not backward compatible)

# How Has This Been Tested?

Please mark the following checks done
- [x] Template functionality checked using [Online Editor](https://domainconnect.paulonet.eu/dc/free/templateedit)
- [x] Template file name follows the pattern `<providerId>.<serviceId>.json`
- [x] resource URL provided with `logoUrl` is actually served by a webserver

# Checklist of common problems

Mark all the checkboxes after conducting the check. Comment on any point which is not fulfilled.
See [Template Quality Guidelines](../README.md#template-quality-guidelines) for details and rationale on each rule.

- [x] `syncPubKeyDomain` is set — **this is mandatory**; omitting it requires explicit justification in the PR description or the PR will be rejected
- [x] `warnPhishing` is **not** set alongside `syncPubKeyDomain` — the two must not appear together
- [x] `syncRedirectDomain` is set whenever the template uses `redirect_uri` in the synchronous flow
- [x] no TXT record contains SPF content (`"v=spf1 ..."`) — use the `SPFM` record type instead
- [x] `txtConflictMatchingMode` is set on every TXT record that must be unique per label or content prefix (e.g. DMARC)
- [x] no variable is used as a bare full record value (e.g. `@ TXT "%foo%"`) unless necessary — prefer `@ TXT "service-foo=%foo%"`; if bare, justify in the PR description
- [x] no bare variable is used as the full `host` label — the non-variable parts are fixed to limit misuse (e.g. `%dkimkey%._domainkey`, not `%dkimhost%`); if bare, justify in the PR description
- [x] no variable is used in the `host` field to create a subdomain — use the `host` parameter or `multiInstance` instead
- [x] `%host%` does not appear explicitly in any `host` attribute
- [x] `essential` is set to `OnApply` on records the end user may need to modify or remove without breaking the template (e.g. DMARC)

## Online Editor test results

**Editor test link(s):**
- Apex test: PASTE-EDITOR-LINK
- Subdomain (host set) test: PASTE-EDITOR-LINK
```

---

## Pre-flight checklist (ours, not part of the PR body)

- [ ] `https://threadmail.space/logo.svg` returns the logo (checklist item is verified by reviewers)
- [ ] `_dck1.threadmail.space` TXT record(s) published (see `README.md` for the openssl snippet)
- [ ] `dc-template-linter threadmail.space.mail.json` passes with zero findings
- [ ] Online Editor: "Check template" clean, apply tested on apex **and** subdomain, links copied
- [ ] File placed at the registry repo root as `threadmail.space.mail.json`
