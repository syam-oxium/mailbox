# documents (CAP-DOC)

Document control and e-signatures for the Workspace-class Email Platform.

Versioned documents with per-document sharing (viewer/editor), check-out locking, ordered
approval workflows, and sequential e-signature envelopes. Signers (internal or external) sign
via unguessable capability-token links; on completion a signature-certificate page is appended
and the final PDF is sealed with a platform RSA key (RSA-SHA256 over its SHA-256), giving a
tamper-evident record. Every change is written to a per-document audit trail.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-DOC |
| Acceptance criteria | SYS-DOC-001 (control), SYS-DOC-002 (approval), SYS-DOC-003 (signing), SYS-DOC-004 (audit) |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure domain core (documents, approvals, signature envelopes, audit events, email
  normalization); no I/O, no framework imports.
- `src/application` — `DocumentsService` use-case orchestration over outbound ports, with
  per-document write serialization and finalize-failure recovery.
- `src/ports` — outbound port interfaces (`DocumentRepo`, `SignatureRequestRepo`, `AuditLog`,
  `DocumentBlobStore`, `PdfStamper`, `Sealer`, `Notifier`, `Clock`, `IdGenerator`, `TokenMinter`).
- `src/adapters` — concrete adapters; in-memory fakes back the unit tests, durable mtime-aware
  JSON stores + a content-addressed blob store back production, `pdf-lib` stamps the certificate
  page and `node:crypto` seals the result (SYS-ENG-002).

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/documents test:unit
```
