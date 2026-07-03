# Release Integrity: Versioned, Signed, Reproducible, Reversible (SYS-ARCH-006)

## Versioning

- Semantic version tags `vMAJOR.MINOR.PATCH`. Tagging triggers
  [`release.yml`](../.github/workflows/release.yml).

## Reproducible builds

- Builds run with `SOURCE_DATE_EPOCH` pinned and a frozen lockfile (`pnpm install --frozen-lockfile`)
  so the same source produces byte-identical artifacts.

## Signed artifacts + provenance

- An SBOM (SPDX JSON) is generated for every release.
- Artifacts are signed with **cosign** (keyless / OIDC); the signature (`.sig`) and certificate
  (`.pem`) are published alongside the tarball and SBOM.
- Verify a release:
  ```bash
  cosign verify-blob \
    --certificate release-vX.Y.Z.tar.gz.pem \
    --signature  release-vX.Y.Z.tar.gz.sig \
    release-vX.Y.Z.tar.gz
  ```

## Reversible upgrades

- Every release records the previous version. Rollback = redeploy the previous signed artifact.
- Database migrations are expand/contract (backward-compatible) with a documented `down` path, so a
  rollback never strands data. See `docs/runbooks/`.
