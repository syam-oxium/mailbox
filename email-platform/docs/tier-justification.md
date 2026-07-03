# Service tier selection & justification (SYS-FND-002)

The deployment targets the **high tier** (Enterprise-equivalent), because the platform must deliver
the security and compliance capabilities in §4.5 (CAP-SEC) and §4.6 (CAP-CMP) that are tier-gated.
Each required §4.5–4.6 feature is mapped below to the tier gate that unlocks it.

## §4.5 Security & access (CAP-SEC)

| Feature | Requirement | Tier gate | Status |
| --- | --- | --- | --- |
| Phishing-resistant 2SV enforcement | SYS-SEC-001 | high | built-in module |
| Anti-spoofing / safety settings | SYS-SEC-002 | core | built-in |
| OAuth-only / legacy protocol disable | SYS-SEC-003 | core | built-in |
| Data Loss Prevention (DLP) | SYS-SEC-004 | high | built-in |
| Context-aware / posture-based access | SYS-SEC-005 | high | built-in |
| Client-side encryption (CSE) | SYS-SEC-006 | high | built-in (KMS-gated) |
| TLS / MTA-STS posture | SYS-SEC-007 | core | built-in |

## §4.6 Compliance & archival (CAP-CMP)

| Feature | Requirement | Tier gate | Status |
| --- | --- | --- | --- |
| Retention (longest-rule-wins) | SYS-CMP-002 | high | built-in |
| Complete-capture journaling | SYS-CMP-003 | high | built-in |
| Legal hold | SYS-CMP-004 | high | built-in |
| eDiscovery search & export | SYS-CMP-005 | high | built-in |
| Compliance footers | SYS-CMP-006 | core | built-in |

## Rationale
In this on-prem build the §4.5–4.6 capabilities are implemented as **built-in modules enabled per
policy** (CAP-FND), so the high-tier feature set is available without an external license gate; the
"tier" here documents the intended capability envelope and the policy defaults shipped in
`config-templates/`.
