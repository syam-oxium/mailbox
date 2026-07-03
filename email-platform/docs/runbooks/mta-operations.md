# MTA operations runbook (SYS-MTA-007)

24/7 owner: **Mail Platform on-call**. Escalation: Deliverability owner → Security lead.

## 1. Queue health
- **Symptom:** outbound queue depth rising / deferrals climbing.
- **Check:** `services/mta` queue metrics (depth, oldest message age, deferral reasons) on the
  Deliverability dashboard.
- **Action:** identify dominant deferral reason (4xx greylisting, connection refused, TLS failure).
  Throttle the affected stream, confirm DNS/MX reachability, and replay once the receiver recovers.
- **Idempotency:** replays are safe — the mail path is idempotent and never double-sends
  (verified by `tests/e2e` redelivery tests, SYS-ENG-003).

## 2. TLS certificates
- **Check:** certificate expiry for inbound MX and MTA-STS policy host (≥ 21 days warning).
- **Action:** rotate via the deployment overlay; reload MTA; verify with a TLS probe and TLS-RPT.

## 3. Blocklists
- **Check:** egress IPs against major DNSBLs (Spamhaus ZEN/SBL/PBL, Barracuda, SpamCop).
- **Action:** follow [blocklist-delisting.md](./blocklist-delisting.md). Pause the affected egress
  pool; shift traffic to a clean pool (stream separation, SYS-MTA-006).

## 4. Abuse / postmaster
- **Check:** `abuse@` and `postmaster@` role mailboxes (SYS-DEL-008).
- **Action:** triage per [abuse-postmaster.md](./abuse-postmaster.md); suppress reported recipients
  (`DeliverabilityService.suppress`) and open an incident if a campaign is implicated.

## 5. Reputation degradation
- **Check:** complaint rate (gate < 0.30%, target < 0.1%) and reputation trend.
- **Action:** the reputation service auto-pauses sends on degradation (SYS-REP-005/006); confirm the
  pause, find the offending stream, and remediate before resuming.
