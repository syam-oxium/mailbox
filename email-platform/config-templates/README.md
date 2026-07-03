# config-templates

Org-tunable configuration for a single-organization on-prem deployment (SYS-ARCH-004).

Copy these templates into your deployment overlay (`deploy/`) and adjust per organization.
Every setting here is intended to be changed at install/operate time **without code changes**.

| File | Purpose | Related requirements |
| --- | --- | --- |
| `org.yaml` | Organization identity, primary domain, OU tree seed | SYS-FND-001/003 |
| `sending-mode.yaml` | **F2 outbound sending mode** (direct own-IP vs smarthost relay) | SYS-ARCH-004, SYS-REP-001/002, SYS-INT-002 |
| `security.yaml` | 2SV, DLP, access-governance, CSE, TLS posture defaults | SYS-SEC-001…007 |
| `retention.yaml` | Retention durations, legal-hold defaults, journaling | SYS-CMP-002/003/004 |
| `deliverability.yaml` | Stream separation, warming, complaint thresholds | SYS-DEL-001…006, SYS-REP-003 |

These map 1:1 to the in-code config schema in `packages/config`.
