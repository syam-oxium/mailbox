/**
 * Outbound retry schedule (Doc-1 SYS-MTA-003). Exponential-ish backoff in seconds; once attempts
 * exceed the schedule length the message is bounced with a DSN.
 */
export const BACKOFF_SECONDS = [0, 300, 900, 3600, 14400, 43200];

export const MAX_ATTEMPTS = BACKOFF_SECONDS.length;

export function nextAttemptDelaySeconds(attempt: number): number | null {
  if (attempt >= MAX_ATTEMPTS) return null;
  return BACKOFF_SECONDS[attempt] ?? null;
}
