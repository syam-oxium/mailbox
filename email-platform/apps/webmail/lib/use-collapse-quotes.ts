'use client';

import { useCallback, useState } from 'react';

/** Per-device preference key for the collapsed quoted-history reading view (Doc-2 UI-THREAD). */
export const COLLAPSE_QUOTES_KEY = 'webmail:collapse-quotes';

function readInitial(): boolean {
  if (typeof window === 'undefined') return true; // Default: new collapsed view.
  try {
    const stored = window.localStorage.getItem(COLLAPSE_QUOTES_KEY);
    return stored === null ? true : stored === 'true';
  } catch {
    return true;
  }
}

/**
 * Reads and persists the "collapse quoted text" preference to localStorage. Defaults to true
 * (the new collapsed view). SSR-safe: the initializer is guarded for `window`.
 */
export function useCollapseQuotes(): [boolean, (next: boolean) => void] {
  const [collapse, setCollapse] = useState<boolean>(readInitial);

  const update = useCallback((next: boolean) => {
    setCollapse(next);
    try {
      window.localStorage.setItem(COLLAPSE_QUOTES_KEY, String(next));
    } catch {
      // Ignore storage failures (private mode / quota); state still updates in-memory.
    }
  }, []);

  return [collapse, update];
}
