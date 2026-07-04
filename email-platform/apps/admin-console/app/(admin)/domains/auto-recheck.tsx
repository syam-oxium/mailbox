'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const POLL_INTERVAL_MS = 30_000;
/** Give up after 30 minutes — records that haven't propagated by then need a human, not a poll. */
const MAX_POLLS = (30 * 60_000) / POLL_INTERVAL_MS;

/**
 * While a domain is unverified, silently re-runs the server-side DNS check every 30 seconds via
 * router.refresh() so the records table flips to Verified without the operator mashing Re-check.
 */
export function AutoRecheck({ verified }: { verified: boolean }) {
  const router = useRouter();
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (verified || expired) return;
    let polls = 0;
    const id = window.setInterval(() => {
      polls += 1;
      if (polls >= MAX_POLLS) {
        window.clearInterval(id);
        setExpired(true);
        return;
      }
      router.refresh();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [verified, expired, router]);

  if (verified || expired) return null;
  return (
    <p role="status" aria-live="polite" className="text-xs text-muted-foreground">
      Checking DNS every 30s while your records propagate…
    </p>
  );
}
