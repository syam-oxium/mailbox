# Deploy runbook (CI/CD → Hostinger VPS)

Workflows live in `.github/workflows/` at the **repo root** (the Mailbox folder):

- **`ci.yml`** — on every PR + push to `main`, on GitHub-hosted runners: `pnpm verify`
  (format/lint/typecheck/depcruise/unit+integration tests/build/traceability) + gitleaks secret scan.
  `pnpm audit` runs as **advisory** (non-blocking).
- **`deploy.yml`** — on push to `main` (or manual "Run workflow"), on a **self-hosted runner on the VPS**:
  local rsync into `/opt/email-platform` + `docker compose up -d --build`.

## Why a self-hosted runner

GitHub's hosted runners can't reach the box — Hostinger's upstream network firewall drops cloud/Azure
IPs (the box's own ufw/iptables are fully open). So a self-hosted runner lives **on the VPS** and deploys
locally: no inbound SSH from GitHub, no firewall changes.

- Installed at `/opt/actions-runner`, registered as systemd service
  `actions.runner.syam-oxium-mailbox.hostinger-vps.service` (runs as root; `RUNNER_ALLOW_RUNASROOT=1`
  via a drop-in). Labels: `self-hosted, linux, x64, hostinger`.
- Manage it: `systemctl status|restart actions.runner.syam-oxium-mailbox.hostinger-vps.service`.
- Re-register (token expired / re-image): get a token with
  `gh api -X POST repos/syam-oxium/mailbox/actions/runners/registration-token --jq .token`, then
  `cd /opt/actions-runner && RUNNER_ALLOW_RUNASROOT=1 ./config.sh --url https://github.com/syam-oxium/mailbox --token <T> --unattended --replace`.

## How deploy works

1. `actions/checkout` on the runner.
2. **Local** rsync `$GITHUB_WORKSPACE/email-platform/` → `/opt/email-platform/` with `--delete` and excludes:
   `node_modules`, `.next`, `.turbo`, `.git`, `**/.dart_tool`, `apps/mobile/build`, `coverage`,
   `test-results`, and **`deploy/compose/.env`** (⚠️ the box holds the real production config — never clobber it).
3. `cd /opt/email-platform/deploy/compose && docker compose up -d --build`.
4. Non-blocking external health check against the `HEALTHCHECK_URL` repo variable
   (`https://threadmail.space/login`).

## One-time VPS prep (already done on 187.127.189.84)

- Docker + compose plugin installed; `git`, `rsync` present.
- `/opt/email-platform/deploy/compose/.env` holds the real production config (excluded from rsync).
- Self-hosted runner installed + online.

## Huddle media firewall (M1 — SFU + TURN)

Huddles run media OUTSIDE Caddy's 443: the mediasoup SFU and the coturn relay need their own UDP/TCP
ports directly reachable. Open these on the Hostinger VPS firewall (host ports; both the VPS panel and
any local `ufw`/`nftables` must allow them). Ranges must match `deploy/compose/.env` — the defaults below
are the compose defaults.

| Port(s)              | Proto   | Service    | Why                                                                 |
|----------------------|---------|------------|---------------------------------------------------------------------|
| `3478`               | UDP+TCP | coturn     | STUN (direct-path discovery) **and** TURN relay control/allocation. |
| `40000-40100`        | UDP+TCP | huddle-sfu | mediasoup `rtcMinPort`–`rtcMaxPort` (`HUDDLE_RTC_MIN/MAX_PORT`).     |
| `49160-49200`        | UDP     | coturn     | TURN relay allocation range (`TURN_RELAY_MIN/MAX_PORT`).             |
| `5349`               | TCP     | coturn     | TURNS (TLS). **Follow-up — not enabled yet** (needs Caddy cert mount). |

Already open from M0: `3478/udp+tcp` (STUN). M1 adds the two ranges above and the TURN relay on 3478.
`HUDDLE_EXTERNAL_IP` in `.env` MUST be the VPS public IP (`187.127.189.84`) — it is both coturn's
`--external-ip` and the SFU's mediasoup `announcedIp`; wrong value = no media (the #1 self-hosting bug).

## Mail-app protocol firewall (POP3S + SMTP submission)

The `protocol` container serves phone/desktop mail apps directly (Caddy cannot front raw TCP), so its
host ports need their own Accept rules in the Hostinger VPS panel firewall (default-deny — traffic to
an unlisted port is silently dropped, which looks exactly like a broken daemon):

| Port(s) | Proto | Service  | Why                                                                  |
|---------|-------|----------|----------------------------------------------------------------------|
| `995`   | TCP   | protocol | POP3S — mail apps fetching the inbox (implicit TLS).                 |
| `587`   | TCP   | protocol | SMTP submission (STARTTLS) — mail apps sending.                      |
| `465`   | TCP   | protocol | SMTP submission (implicit TLS) — alternative submission port.        |

TLS: Caddy obtains/renews the certificate for `MAIL_HOSTNAME` (mail-host site block in the Caddyfile;
the A record already exists — it's the MX target) and the daemon reads it from the `caddy_data`
volume, waiting at startup until the first issuance lands. No new DNS is needed: clients use the
same `mail.<platform-domain>` host the MX already points at.

## Secrets / variables

The self-hosted flow needs **no SSH secrets**. `VPS_HOST/USER/SSH_KEY/SSH_PORT` secrets remain set but are
unused by the current deploy (kept for reference / a possible hosted-runner fallback). Repo variable
`HEALTHCHECK_URL = https://threadmail.space/login`.

## Trigger a deploy

Push to `main`, or Actions tab → **deploy** → "Run workflow".

## Rollback

```bash
cd /opt/email-platform/deploy/compose
docker compose up -d --build   # rebuilds from whatever source is currently on the box
```

> The image-registry flow (`docker-compose.prod.yml` + GHCR) is kept in this folder but is **not** the
> active path; active CD uses local rsync + `docker compose up -d --build` on the self-hosted runner.
