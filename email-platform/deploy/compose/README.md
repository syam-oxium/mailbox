# Self-hosted email platform — one-command install

Brings up the whole product on a single server with `docker compose up`:

| Service | Role | Ports |
|---|---|---|
| **caddy** | Reverse proxy + automatic HTTPS (Let's Encrypt) | 80, 443 |
| **webmail** | Webmail app (Next.js) | internal 3000 |
| **admin** | Admin console + onboarding (Next.js) | internal 3000 |
| **inbound** | MX-facing SMTP daemon → delivers to mailboxes | 25 |
| **postfix** | Outbound MTA (queue + direct-to-MX, per-domain DKIM) | internal 587 |

Durable state (accounts, domains + DKIM keys, mailboxes) lives on the `appdata` volume.

## Prerequisites
- A server (OVH / Hetzner / any dedicated or VPS) with **Docker + Docker Compose**.
- **Outbound port 25 open** (required to deliver mail — open on OVH/dedicated; **blocked on AWS EC2**).
- **Reverse DNS (PTR)** for the server IP set to your mail hostname.
- A domain you control, with DNS you can edit.

## Install
```bash
cp .env.example .env
# edit .env: your domains, mail hostname, server IP, and INBOUND_SECRET=$(openssl rand -hex 24)
docker compose up -d --build
```
Then open `https://<ADMIN_DOMAIN>`:
1. Create your admin account (first-run genesis).
2. **Add your domain** — the platform generates its DKIM key and shows the exact DNS records
   (verify TXT, MX, SPF, DKIM, DMARC) to publish. Publish them, then **Re-check**.
3. Create your team users. They sign in at `https://<WEBMAIL_DOMAIN>` and send/receive on your domain.

Each domain you add gets its own DKIM key automatically — the stack is domain-agnostic.

## Optional infra (future AI / search / scale)
```bash
docker compose --profile infra up -d   # adds postgres, redis, nats, minio, opensearch
```

## Data & backups
Back up the `appdata` Docker volume regularly (it holds all mail + accounts + private DKIM keys):
```bash
docker run --rm -v email-platform_appdata:/data -v "$PWD":/backup alpine \
  tar czf /backup/appdata-backup.tgz -C /data .
```

## Notes
- The onboarding wizard is the single place domains/DKIM are configured — no manual server edits.
- On AWS the outbound hop is blocked (port 25); move to OVH/dedicated for real delivery.
