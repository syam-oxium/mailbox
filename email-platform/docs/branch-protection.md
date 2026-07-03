# Branch Protection & Review Policy (SYS-ENG-007)

`main` is protected. These rules are enforced in the repository settings and mirrored here so the
policy is reviewable in-tree.

## Required before merge

- **Pull request required** — no direct pushes to `main`.
- **≥1 approving review** for all changes; **≥2 approving reviews** when the PR touches
  security-sensitive paths (see [`CODEOWNERS`](../.github/CODEOWNERS)). CODEOWNERS review from
  `@platform/security` is mandatory on those paths — this is the "second reviewer" control.
- **Required status checks** (from [`ci.yml`](../.github/workflows/ci.yml)):
  - `verify` (format, lint, typecheck, depcruise, unit, integration, build, traceability)
  - `verify:full` (e2e + accessibility)
  - `dependency-scan` (pnpm audit, fail on high/critical)
  - `secret-scan` (gitleaks)
  - `sast` (CodeQL)
- **Up-to-date branches** — PRs must be rebased on the latest `main`.
- **Linear history** + **no force-push** + **no branch deletion**.
- **Conversation resolution required**.

## Security-sensitive paths (second reviewer mandatory)

`services/security-access`, `services/auth-email`, `services/inbound-security`,
`services/identity-directory`, `services/compliance-archival`,
`packages/ui/src/lib/sanitize-html.ts`, and `.github/workflows/`.
