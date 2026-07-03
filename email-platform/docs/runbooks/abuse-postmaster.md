# Abuse / postmaster mailbox runbook (SYS-DEL-008)

Owner: **Trust & Safety**. Role mailboxes: `abuse@`, `postmaster@` (see
`config-templates/deliverability.yaml → role_mailboxes`).

## Cadence
- Monitored continuously; triaged at least once per business day and on alert.

## Triage
1. **Feedback loops (FBL) / complaints:** parse ARF reports; suppress the complaining recipient
   (`DeliverabilityService.processFeedback`), and attribute to a sending stream/campaign.
2. **Spam reports about us:** identify the sender (account/app); if compromised, disable and rotate
   credentials; if a misconfigured campaign, pause it.
3. **Inbound abuse (we are the target):** forward to inbound-security; tune filters / quarantine.
4. **Bounces / NDRs:** hard bounces are auto-suppressed (SYS-DEL-004); investigate sudden spikes.

## Escalation
- Sustained complaint rate above the gate (0.30%) → page Deliverability owner; reputation service
  pauses sends automatically (SYS-REP-005/006).
