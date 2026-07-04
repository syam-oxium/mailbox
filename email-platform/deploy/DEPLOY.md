# Deploy runbook (CI/CD → Hostinger VPS)

Workflows live in `.github/workflows/` at the **repo root** (the Mailbox folder):

- **`ci.yml`** — on every PR + push to `main`: `pnpm verify` (format/lint/typecheck/depcruise/unit+integration
  tests/build/traceability) + gitleaks secret scan. `pnpm audit` runs as **advisory** (non-blocking).
- **`deploy.yml`** — on push to `main` (or manual "Run workflow"): **rsyncs the source to the VPS and
  rebuilds the compose stack on the box** — the same flow that was done manually, now automated.

## How deploy works

1. Checkout, then rsync `email-platform/` → `root@<VPS>:/opt/email-platform/` with `--delete` and these
   excludes: `node_modules`, `.next`, `.turbo`, `.git`, `**/.dart_tool`, `apps/mobile/build`, `coverage`,
   `test-results`, and **`deploy/compose/.env`** (⚠️ the box holds the real production config — never clobber it).
2. SSH in and run `cd /opt/email-platform/deploy/compose && docker compose up -d --build`.
3. Optional external health check against `HEALTHCHECK_URL` (non-blocking).

## Required repo secrets (Settings → Secrets and variables → Actions)

| Secret | Value |
|--------|-------|
| `VPS_HOST` | `187.127.189.84` |
| `VPS_USER` | `root` |
| `VPS_SSH_KEY` | Private SSH key (PEM); its public half is in the VPS `~/.ssh/authorized_keys` |
| `VPS_SSH_PORT` | `22` |

Repo **variable**: `HEALTHCHECK_URL` = `https://threadmail.space/login`.

## One-time VPS prep (already done on 187.127.189.84)

- Docker + compose plugin installed.
- `/opt/email-platform/deploy/compose/.env` holds the real production config (threadmail.space domains,
  ACME email, `INBOUND_SECRET`, etc.). This file is **excluded from rsync** and must never be overwritten.
- The CI deploy key's public half is in `root@<VPS>:~/.ssh/authorized_keys`.

## Trigger a deploy

- Push to `main`, **or** Actions tab → **deploy** → "Run workflow".

## Rollback

SSH to the box and roll back the source (e.g. `git`-less: re-rsync a previous commit) or rebuild:

```bash
cd /opt/email-platform/deploy/compose
docker compose up -d --build   # rebuilds from whatever source is currently on the box
```

> Alternative image-registry flow (`docker-compose.prod.yml` + GHCR) is kept in this folder but is **not**
> the active path; the active CD uses rsync + `docker compose up -d --build`.
