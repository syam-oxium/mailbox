/**
 * Collapse a burst of calls into one trailing call.
 *
 * Used for route refreshes driven by the notification stream. A refresh re-runs the mail layout's
 * server work — every system folder listing, the external accounts, the identity lookup, the
 * settings read — so doing it once per delivered message turns a ten-message burst into ten full
 * re-renders of work that only needed doing once.
 *
 * Trailing rather than leading: the point is to reflect the state AFTER the burst settles, and a
 * leading call would show counts that are already out of date by the time it lands.
 */
export interface Coalescer {
  /** Request a call. Repeated requests within the window collapse into one. */
  schedule: () => void;
  /** Drop any pending call. Call on unmount so a fired timer cannot touch a dead component. */
  cancel: () => void;
}

export function createCoalescer(run: () => void, waitMs: number): Coalescer {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    schedule: () => {
      cancel();
      timer = setTimeout(() => {
        timer = null;
        run();
      }, waitMs);
    },
    cancel,
  };
}
