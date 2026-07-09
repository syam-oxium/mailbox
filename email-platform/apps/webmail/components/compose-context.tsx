'use client';

import { createContext, useContext } from 'react';

export interface ComposeInitial {
  to?: string;
  cc?: string;
  subject?: string;
  /** HTML body to preload (e.g. a quoted forward). */
  body?: string;
  /**
   * Send through a linked external account (SYS-EXT-001) instead of the primary mailbox — the SAME
   * composer surface, but From becomes the external address and submission relays over its SMTP.
   */
  external?: { accountId: string; accountEmail: string };
}

export interface ComposeApi {
  /** Open the docked composer, optionally prefilled (reply / forward). */
  open: (initial?: ComposeInitial) => void;
}

export const ComposeContext = createContext<ComposeApi | null>(null);

export function useCompose(): ComposeApi {
  const ctx = useContext(ComposeContext);
  if (!ctx) throw new Error('useCompose must be used within the mail shell');
  return ctx;
}
