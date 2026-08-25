'use client';

import { useEffect } from 'react';
import { reportError } from '@app/components/error-report';

/**
 * Last-resort boundary: catches errors thrown by the ROOT layout itself, which `app/error.tsx`
 * cannot — at that point React has no layout left to render into, so this component supplies its own
 * `<html>`/`<body>`. Deliberately dependency-free (inline styles, no design-system imports): the
 * most likely reason to be here is that something in the shared UI or font pipeline is what broke.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportError(error, { boundary: 'global', digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '1rem',
          fontFamily: 'system-ui, sans-serif',
          background: '#101214',
          color: '#f5f4f2',
          padding: '2rem',
          textAlign: 'center',
        }}
      >
        <h1 style={{ fontSize: '1.5rem', margin: 0 }}>The admin console could not start</h1>
        <p style={{ maxWidth: '32rem', opacity: 0.75, margin: 0 }}>
          An unexpected error stopped the app from loading. Reloading usually clears it.
        </p>
        {error.digest ? (
          <p style={{ fontFamily: 'monospace', fontSize: '0.75rem', opacity: 0.6 }}>
            Reference: {error.digest}
          </p>
        ) : null}
        <button
          onClick={reset}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: '0.5rem',
            border: '1px solid #4a4844',
            background: '#2a2825',
            color: 'inherit',
            cursor: 'pointer',
          }}
        >
          Reload
        </button>
      </body>
    </html>
  );
}
