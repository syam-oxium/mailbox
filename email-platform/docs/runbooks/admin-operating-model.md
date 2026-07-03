# Admin operating model (SYS-WAM-001/002/006)

Owner: **Workspace admin**. This documents each adopted WAM section, its owner, and the features
enabled, mapped to tier (SYS-WAM-001), the least-privilege role model (SYS-WAM-002), and the
security-health review (SYS-WAM-006).

## Adopted WAM sections

| Section | Owner | Features enabled | Tier |
| --- | --- | --- | --- |
| WAM-1 Directory & OUs | Workspace admin | OU tree, user lifecycle, configuration groups | core |
| WAM-2 Mail policy | Mail Platform on-call | routing, quotas, auto-forward gating, retention | core |
| WAM-3 Security center | Security lead | dashboard, health, investigation tool, activity rules | core |
| WAM-4 Reporting & alerts | Security lead | reporting, alert center, admin email alerts, warehouse export | core |
| WAM-5 Log search | Mail Platform on-call | message tracing / MLS | core |
| WAM-7 App-admin module | Support lead | members, shared labels, auto-assignment, SLA/business-hours, audit | high |

## Least-privilege roles (SYS-WAM-002)

| Role | May do | May NOT do |
| --- | --- | --- |
| Help Desk | reset 2SV, view tracing | read content, change security policy |
| Archival / Compliance officer | eDiscovery, holds, exports | change mail routing, manage users |
| Security Center | quarantine review, investigation, alerts | manage retention/holds |
| Delegated admin | scoped OU user mgmt | org-wide policy, break-glass |
| Super-admin (minimized) | everything | (day-to-day use discouraged; see break-glass) |

Super-admins are kept to the minimum; the break-glass account is secured per
[break-glass.md](./break-glass.md).

## Security-health review (SYS-WAM-006)
- Quarterly review of recommended settings; each exception is logged with owner, rationale, and a
  review date in the security-health exceptions register.
