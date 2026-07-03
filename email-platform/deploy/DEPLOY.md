# Deploy runbook (CI/CD → Hostinger VPS)

The pipeline lives in `.github/workflows/` at the **repo root** (the Mailbox folder):

- **`ci.yml`** — runs on every PR + push to `main`: `pnpm verify` (format/lint/typecheck/depcruise/unit+integration tests/build/traceability), `pnpm audit`, gitleaks secret scan, CodeQL SAST.
- **`deploy.yml`** — runs on push to `main` (or manual "Run workflow"): builds 4 images, pushes them to GHCR, then SSHes into the VPS and rolls the stack forward.

## Images built and pushed to GHCR

| Image | Dockerfile | Notes |
|-------|-----------|-------|
| `mailbox-webmail` | `Dockerfile.next` (`APP=webmail`) | Next.js webmail |
| `mailbox-admin` | `Dockerfile.next` (`APP=admin-console`) | Next.js admin console |
| `mailbox-inbound` | `Dockerfile.daemon` | MX-facing inbound SMTP daemon (:25) |
| `mailbox-postfix` | `Dockerfile.postfix` | Outbound MTA (:587) |

Tagged `:latest` and `:<git-sha>`. Registry path: `ghcr.io/<owner>/mailbox-<name>`.

## GitHub secrets to add (Settings → Secrets and variables → Actions)

| Secret | Value |
|--------|-------|
| `VPS_HOST` | VPS IP / hostname |
| `VPS_USER` | SSH user (root, or a deploy user in the `docker` group) |
| `VPS_SSH_KEY` | Private SSH key (PEM) — public half goes in the VPS `~/.ssh/authorized_keys` |
| `VPS_SSH_PORT` | Optional; defaults to 22 |

`GITHUB_TOKEN` (used to push to GHCR and to `docker login` on the VPS) is provided automatically.

## One-time VPS setup

```bash
# 1. Install Docker + compose plugin
curl -fsSL https://get.docker.com | sh

# 2. Create the app dir and the env file
sudo mkdir -p /opt/mailbox
sudo cp .env.prod.example /opt/mailbox/.env   # then edit it
#    - set IMAGE_PREFIX=ghcr.io/<owner>
#    - set WEBMAIL_DOMAIN / ADMIN_DOMAIN / ACME_EMAIL (must resolve to this VPS)
#    - set PLATFORM_DOMAIN / MAIL_* and a strong INBOUND_SECRET (openssl rand -hex 24)

# 3. DNS: point WEBMAIL_DOMAIN, ADMIN_DOMAIN, and the MX at this VPS.
#    Open ports 80, 443 (TLS/ACME) and 25 (inbound SMTP).

# 4. Make sure the deploy key's public half is authorized:
#    cat deploy_key.pub >> ~/.ssh/authorized_keys
```

If GHCR packages are **private**, the VPS pulls them using the workflow's `GITHUB_TOKEN` at deploy
time — no manual `docker login` needed on the box. (If you ever pull manually, run
`echo <PAT> | docker login ghcr.io -u <user> --password-stdin` with a `read:packages` PAT.)

## Trigger a deploy

- Push to `main`, **or**
- Actions tab → **deploy** → "Run workflow".

The deploy job scp's `docker-compose.prod.yml` + `Caddyfile` to `/opt/mailbox`, then runs
`docker compose -f docker-compose.prod.yml pull && up -d` with `IMAGE_TAG=<git-sha>`.

## Rollback

SSH to the VPS and pin the previous SHA:

```bash
cd /opt/mailbox
IMAGE_TAG=<previous-sha> docker compose -f docker-compose.prod.yml up -d
```
