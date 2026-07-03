'use client';

import { useEffect } from 'react';

/** Registers the service worker for installability + offline shell (Doc-2 UI-RWD-003). */
export function registerServiceWorker(
  nav: Pick<Navigator, 'serviceWorker'> | undefined = typeof navigator !== 'undefined'
    ? navigator
    : undefined,
): Promise<unknown> | undefined {
  if (!nav || !('serviceWorker' in nav)) return undefined;
  return nav.serviceWorker.register('/sw.js').catch(() => undefined);
}

export function PwaRegister() {
  useEffect(() => {
    registerServiceWorker();
  }, []);
  return null;
}
