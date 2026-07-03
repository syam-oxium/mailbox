'use client';

/**
 * Session-expiry warning (Doc-2 UI-A11Y-032 Timing Adjustable, UI-A11Y-083): warns before the
 * session ends and lets the user extend it. Controlled (caller owns the countdown) so the timing is
 * adjustable and the component stays deterministically testable.
 */
export function SessionTimeoutWarning({
  secondsRemaining,
  warnAtSeconds = 120,
  onExtend,
}: {
  secondsRemaining: number;
  warnAtSeconds?: number;
  onExtend: () => void;
}) {
  if (secondsRemaining > warnAtSeconds) return null;
  const mins = Math.max(0, Math.floor(secondsRemaining / 60));
  const secs = Math.max(0, secondsRemaining % 60);
  return (
    <div
      role="alertdialog"
      aria-labelledby="session-timeout-title"
      aria-describedby="session-timeout-desc"
      className="rounded-lg border border-warning/50 bg-warning/10 p-4"
    >
      <p id="session-timeout-title" className="font-semibold">
        Your session is about to expire
      </p>
      <p id="session-timeout-desc" className="text-sm text-muted-foreground">
        For your security you’ll be signed out in {mins}:{String(secs).padStart(2, '0')}. You can
        stay signed in.
      </p>
      <button
        type="button"
        onClick={onExtend}
        className="mt-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
      >
        Stay signed in
      </button>
    </div>
  );
}
