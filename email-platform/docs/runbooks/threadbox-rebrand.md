# Runbook — renaming Threadmail to Threadbox

The product is being renamed from **Threadmail** (`threadmail.space`) to **Threadbox**
(`threadbox.space`), pointing at the same deployment. This runbook is the inventory of everything
that still says the old name, in the order it is safe to change.

Status as of 2026-08-25: `threadbox.space` has **no DNS record**; `threadmail.space` is live and
serving. Nothing below is urgent, but the two items in §1 are user-visible today.

> The desktop client (`apps/desktop`) already handles the changeover on its own: a fresh install
> probes `threadbox.space` first and falls back to `threadmail.space`, so new installs move over the
> moment DNS resolves. Existing installs keep the server they connected to — see
> [app-desktop.md](../deep-dive/app-desktop.md) §3.

---

## 1. Wrong on the live site right now

**The wordmark reads "ThreatMail".** `packages/ui/src/logo.tsx` renders `WORDMARK_PATH`, a vector
path whose glyphs spell **ThreatMail** — with a `t`, not a `d`. The surrounding code calls it
Threadmail (`aria-label="Threadmail"`), so the mismatch has never shown up in a text search. It is
visible on the login page at `https://threadmail.space/login`, which is the first thing every new
user sees.

This needs new artwork either way for the rename, so fix it there rather than patching the path:
replace `WORDMARK_PATH` with a "Threadbox" wordmark and update the two `aria-label`s in the same
file. `LogoMark` (the icon) needs no change — it is a shape, not a word.

Affected surfaces, all via the shared `Logo`/`LogoMark` components: webmail login, webmail top bar
(`apps/webmail/components/app-topbar.tsx`), admin console.

**Browser tab titles** still say Threadmail:

| File | Value |
| --- | --- |
| `apps/webmail/app/layout.tsx` | `title`, `description` metadata |
| `apps/admin-console/app/layout.tsx` | `title`, `description` metadata |
| `apps/webmail/public/manifest.webmanifest` | `name` / `short_name` are generic ("Email Platform Webmail") — set them to Threadbox at the same time |

---

## 2. Infrastructure — do this before the app strings

Renaming the app while DNS still only answers on the old host produces a site that calls itself
Threadbox and cannot be reached at threadbox.space. Order matters.

1. **DNS** — point `threadbox.space` (and `mail.threadbox.space` for MX) at the VPS. See
   [email-deliverability-dns.md](email-deliverability-dns.md).
2. **Reverse proxy** — a DNS record alone is not enough: the vhost and the TLS certificate must
   cover the new hostname, or the browser gets a certificate error rather than the app. Keep
   `threadmail.space` served alongside it.
3. **Redirect, do not cut over** — serve a 301 from `threadmail.space` to `threadbox.space` only
   once mail flow is confirmed on the new host. Existing users have bookmarks, and every desktop
   install that has already connected keeps requesting the old host by design.
4. **Mail identity is the slow part.** MX, SPF, DKIM selectors and DMARC are per-domain, and
   provisioned mailboxes carry `@threadmail.space` addresses. Renaming the web host does NOT rename
   anybody's email address. Decide explicitly whether users keep their old addresses (old domain
   stays as an accepted-domain forever) or get new ones (a migration, not a rename).

---

## 3. Code and config references

Grouped by what breaks if you miss one.

**Runtime behaviour** — a stale value here changes what the software does:

| File | What |
| --- | --- |
| `apps/desktop/src/shared/config.ts` | `KNOWN_SERVERS` probe order. Leave as-is during the changeover; drop `threadmail.space` only once the old host stops answering. |
| `deploy/ops.mts` | `MAIL_PLATFORM_DOMAIN`, `MAIL_MX`, `MAIL_DMARC_RUA` examples |
| `services/identity-directory/src/adapters/outbound/domain-connect-http.ts` | outbound `User-Agent` string |
| `services/inbound-security/src/daemon.ts` | SMTP greeting banner (`'threadmail inbound'`) |

**Generated Message-IDs** — cosmetic, but they appear in recipients' mail headers forever:

- `apps/webmail/app/api/inbound/route.ts`, `apps/webmail/lib/inbound-filing.ts` — the
  `@threadmail` fallback domain used when an inbound message has no Message-ID.
- `apps/admin-console/lib/welcome-mail.ts` — same fallback in the welcome mail.

**Domain Connect provider template** — `deploy/domain-connect/` is a submission to DNS providers
(GoDaddy et al.) and is keyed by `providerId`. Renaming it is **not** a find-and-replace: the
template is registered externally under `threadmail.space`, so a rename means re-submitting and
supporting both until providers pick up the new one. Files: `threadmail.space.mail.json`,
`README.md`, `onboarding-emails.md`, `PR-SUBMISSION.md`. Do this last, or not at all.

**Docs and ops** — `deploy/DEPLOY.md` (incl. the `HEALTHCHECK_URL`), `docs/adr/dns-auto-connect-plan.md`,
and the deep-dive docs that quote hostnames.

---

## 4. Things that must NOT be renamed

- **Existing mailbox addresses and stored `Message-ID`s.** Threading is keyed on Message-ID
  (see the mailbox deep-dive); rewriting historical ids would split every existing conversation.
- **The `ep_webmail_session` cookie name** and any other on-disk key — renaming logs everyone out
  and, for keyed stores, orphans data.
- **The desktop app's config directory** (`Threadbox` — already the new name) once installs exist in
  the field, or users silently lose their saved server and window state.
- **DKIM selectors** that are already published and signing live mail.

---

## 5. Verification

After each stage, not at the end:

```bash
curl -sS -o /dev/null -w '%{http_code} %{url_effective}\n' -L https://threadbox.space/login
```

- Send a message in and out and confirm SPF/DKIM/DMARC still pass (the admin console's domain
  checker grades this).
- Launch a **fresh** desktop install (delete `settings.json`) and confirm the probe now picks
  `threadbox.space`; launch an existing one and confirm it did *not* move.
- `pnpm verify` — the traceability gate and tests must stay green.
