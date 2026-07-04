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
