#!/usr/bin/env bash
#
# Email Platform — local installer / orchestration entrypoint.
#
# Brings up the stateful infrastructure, then prints the genesis first-run URL.
# On a fresh install NO credentials exist: the first admin to complete secured
# setup becomes the genesis super-admin (Doc-1 §2.3 / Doc-2 UI-ADM-005).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$ROOT/deploy/compose/docker-compose.yml"

echo "==> Email Platform installer"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: docker is required (see deploy/installer/README.md)." >&2
  exit 1
fi

if [ ! -f "$ROOT/deploy/config-templates/.env" ]; then
  echo "==> No .env found; copying the template. Edit secrets before production use."
  cp "$ROOT/deploy/config-templates/.env.example" "$ROOT/deploy/config-templates/.env"
fi

echo "==> Starting infrastructure (Postgres/Redis/NATS/MinIO/OpenSearch)"
docker compose -f "$COMPOSE_FILE" up -d

echo "==> Building workspace"
corepack enable
pnpm install --frozen-lockfile
pnpm run build

cat <<'EOF'

==> Done.

Next steps:
  1. Start the admin console:  pnpm --filter @email-platform/admin-console start
  2. Open http://localhost:3001 — you will be routed to the genesis first-run flow.
  3. Enrol a phishing-resistant 2SV factor and set a recovery contact.
  4. The genesis flow is permanently disabled once a super-admin exists.

Webmail:  pnpm --filter @email-platform/webmail start  (http://localhost:3000)
EOF
