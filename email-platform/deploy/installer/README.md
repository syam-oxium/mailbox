# Installer & Genesis Bootstrap

On a fresh install the platform creates **no default credentials**. The first administrator to
complete secured setup becomes the **genesis super-admin** — the root of trust (Doc-1 §2.3,
RISK-32; Doc-2 UI-ADM-005).

Flow:

1. `docker compose -f deploy/compose/docker-compose.yml up -d` brings up infra.
2. The admin console detects "no accounts exist" and routes to the genesis first-run flow.
3. The first user enrols a phishing-resistant 2SV factor and sets a recovery/break-glass contact.
4. A super-admin account is created and the genesis flow is permanently disabled.

The genesis domain logic is implemented in `services/identity-directory` (CAP-FND) and surfaced by
`apps/admin-console`. This directory carries the orchestration entrypoint and upgrade scripts.
