# Blocklist / DNSBL delisting runbook (SYS-DEL-006)

Owner: **Deliverability owner**.

## Monitoring
- `DeliverabilityService.blocklistListings()` polls configured DNSBLs (see
  `config-templates/deliverability.yaml → blocklist_monitoring`).
- Alert fires when any egress IP or sending domain is listed.

## Response
1. **Contain:** pause the affected egress pool; route new sends through a clean pool
   (stream separation, SYS-MTA-006).
2. **Diagnose:** pull recent telemetry for the listed entity (spam rate, bounce spikes, content
   patterns). Check for a compromised account or a misconfigured bulk campaign.
3. **Remediate:** fix the root cause (suppress bad recipients, disable the offending sender,
   tighten auth). Confirm complaint rate is back under target.
4. **Delist:** submit the delisting request to the specific blocklist (Spamhaus/Barracuda/SpamCop)
   with evidence of remediation.
5. **Verify & resume:** re-poll until clear, then ramp the pool back using the warming plan
   (`ReputationService.planWarming`).

## Post-incident
- Record the listing, cause, and resolution in the incident log; review whether warming or stream
  separation needs adjustment.
