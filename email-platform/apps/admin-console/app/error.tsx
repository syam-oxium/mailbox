'use client';

import { useEffect } from 'react';
import { Button } from '@email-platform/ui';
import { reportError } from '@app/components/error-report';

/**
 * Route-segment error boundary for the admin console. Without one, a crash in any panel replaced the
 * whole console with the framework's bare error page — leaving an administrator mid-incident with no
 * navigation and no reference to quote. See the webmail boundary for the full rationale.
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
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        This panel failed to load. No configuration was changed.
      </p>
      {error.digest ? (
        <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
      ) : null}
      <div className="flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button variant="outline" onClick={() => window.location.assign('/')}>
          Back to dashboard
        </Button>
      </div>
    </div>
  );
}
