'use client';

import { useEffect } from 'react';
import { Button } from '@email-platform/ui';
import { reportError } from '@app/components/error-report';

/**
 * Route-segment error boundary. Next.js renders this in place of the crashed subtree, so a failure
 * anywhere under `/mail` costs the user that panel — not the whole application.
 *
 * Before this existed, ANY uncaught render or data-fetch error produced the framework's bare
 * "Application error: a server-side exception has occurred" page: no navigation, no way back, and
 * (in production, where React strips messages) no clue what went wrong. The digest below is the
 * only handle a user can quote to an administrator, so it is shown deliberately.
 */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportError(error, { boundary: 'app', digest: error.digest });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="font-serif text-2xl">Something went wrong</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        This part of the app failed to load. Your mail is safe — nothing was lost.
      </p>
      {error.digest ? (
        <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
      ) : null}
      <div className="flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button variant="outline" onClick={() => window.location.assign('/mail')}>
          Back to inbox
        </Button>
      </div>
    </div>
  );
}
