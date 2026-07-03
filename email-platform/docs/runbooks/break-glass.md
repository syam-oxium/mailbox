# Super-admin break-glass runbook (SYS-FND-004)

Owner: **Security lead**.

## The account
- A dedicated super-admin (`breakglass@<org>`) created during genesis bootstrap.
- Secured with a **phishing-resistant** 2-step factor (security key / passkey) — SYS-SEC-001.
- **Excluded** from automated deprovisioning and from routine day-to-day use.
- Credentials/factor stored offline in a sealed vault; access is two-person controlled.

## When to use
- Loss of all other super-admin access, or an identity-provider outage that blocks normal admin
  sign-in during an incident.

## Procedure
1. Two authorized custodians retrieve the sealed credentials together.
2. Sign in; the action is recorded in the audit log (SYS-ENG-006) and alerts the Security lead
   (admin email alerts, SYS-WAM-004).
3. Perform only the minimum required recovery actions.
4. Rotate the break-glass factor/credentials and re-seal afterward.

## Post-use review
- Mandatory incident review within 24h; confirm audit export captured the session
  (SYS-ADM-005 / SYS-CMP-005).
