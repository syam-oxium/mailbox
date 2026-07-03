# Kubernetes Deployment

Reference manifests for the platform's stateful infrastructure and the two
Next.js front-ends. These are a starting point for a self-hosted cluster; tune
resources, storage classes, and ingress for your environment.

```
kubectl apply -k deploy/k8s
```

Layout:

- `namespace.yaml` — the `email-platform` namespace.
- `infra.yaml` — Postgres, Redis, NATS, MinIO, OpenSearch (StatefulSets + Services).
- `webmail.yaml` / `admin-console.yaml` — app Deployments + Services.
- `ingress.yaml` — host routing for `mail.*` and `admin.*`.
- `kustomization.yaml` — ties it together.

Secrets (DB passwords, KMS refs, session keys) must be supplied out-of-band via
a `Secret` named `email-platform-secrets`; never commit real secrets.
